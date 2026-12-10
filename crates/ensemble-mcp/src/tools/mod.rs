mod agentic;
mod chapters;
mod lore;
mod media;
mod project;

use crate::activity::{AgentActivityEvent, AgentActivityType};
use crate::security::{ApprovalPromptSpec, ApprovalRiskLevel};
use crate::server::EnsembleMcpService;
use chrono::Utc;
use rmcp::handler::server::router::tool::ToolRouter;
use rmcp::model::{CallToolResult, ContentBlock, Tool};
use serde_json::Value;
use tokio_util::sync::CancellationToken;

pub(crate) fn ok_json(value: Value) -> CallToolResult {
    CallToolResult::success(vec![ContentBlock::text(value.to_string())])
}

pub(crate) fn err_text(msg: impl Into<String>) -> CallToolResult {
    CallToolResult::error(vec![ContentBlock::text(msg.into())])
}

pub(crate) fn check_read(service: &EnsembleMcpService, tool: &str) -> Result<(), CallToolResult> {
    let caller = service.caller_session();
    service
        .handler
        .security()
        .check_read_allowed(&caller.name, tool)
        .map_err(err_text)
}

pub(crate) struct WriteAuthSpec {
    pub tool_name: String,
    pub plain_action_summary: String,
    pub target_label: String,
    pub impact_summary: String,
    pub has_unsaved_edits: bool,
    pub risk_level: ApprovalRiskLevel,
    pub diff_preview: String,
    pub raw_params: Value,
}

pub(crate) async fn authorize_write(
    service: &EnsembleMcpService,
    spec: WriteAuthSpec,
    cancel_token: CancellationToken,
) -> Result<(), CallToolResult> {
    let caller = service.caller_session();
    let prompt = ApprovalPromptSpec {
        session_id: service.session_id.clone(),
        agent_name: caller.name,
        agent_model: service.resolve_caller_model(None),
        transport: service.transport_label.clone(),
        tool_name: spec.tool_name,
        plain_action_summary: spec.plain_action_summary,
        target_label: spec.target_label,
        impact_summary: spec.impact_summary,
        has_unsaved_edits: spec.has_unsaved_edits,
        risk_level: spec.risk_level,
        diff_preview: spec.diff_preview,
        raw_params_json: serde_json::to_string_pretty(&spec.raw_params)
            .unwrap_or_else(|_| "{}".to_string()),
    };

    service
        .handler
        .security()
        .authorize_write(prompt, cancel_token)
        .await
        .map_err(err_text)
}

pub(crate) fn emit_tool_activity(
    service: &EnsembleMcpService,
    category: &str,
    summary: String,
    details: String,
    chapter_index: i32,
    word_count_delta: i32,
    explicit_model: Option<&str>,
) {
    let caller = service.caller_session();
    let model = service.resolve_caller_model(explicit_model);
    service.handler.emit_activity(AgentActivityEvent {
        id: uuid::Uuid::new_v4().to_string(),
        timestamp: Utc::now(),
        event_type: AgentActivityType::Action,
        agent_name: caller.name,
        agent_role: caller.role,
        agent_model: model,
        category: category.to_string(),
        summary,
        details,
        chapter_index,
        word_count_delta,
        error_message: String::new(),
    });
}

pub fn build_tool_router() -> ToolRouter<EnsembleMcpService> {
    let mut router = ToolRouter::new();
    router.merge(EnsembleMcpService::project_tool_router());
    router.merge(EnsembleMcpService::chapters_tool_router());
    router.merge(EnsembleMcpService::lore_tool_router());
    router.merge(EnsembleMcpService::agentic_tool_router());
    router.merge(EnsembleMcpService::media_tool_router());
    router
}

pub fn all_tool_definitions() -> Vec<Tool> {
    build_tool_router().list_all()
}

pub fn get_mcp_all_tool_definitions() -> Value {
    serde_json::to_value(all_tool_definitions()).unwrap_or_else(|_| serde_json::json!([]))
}
