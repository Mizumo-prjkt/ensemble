use crate::error::{AppError, AppResult};
use crate::state::AppState;
use ensemble_mcp::{AgentActivityEvent, AgentInstallResult, McpAgentInstaller, McpServer};
use serde::Serialize;
use tauri::State;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct McpStatusDto {
    pub running: bool,
    pub port: u16,
    pub endpoint: String,
    pub connected_clients: usize,
    pub discovery_file_path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AgentActivityDto {
    pub id: String,
    pub agent_name: String,
    pub action: String,
    pub summary: String,
    pub timestamp: String,
}

impl From<&AgentActivityEvent> for AgentActivityDto {
    fn from(ev: &AgentActivityEvent) -> Self {
        let action = if ev.category.trim().is_empty() {
            ev.event_type.as_str().to_string()
        } else {
            ev.category.clone()
        };
        let summary = if ev.summary.trim().is_empty() {
            ev.details.clone()
        } else {
            ev.summary.clone()
        };
        Self {
            id: ev.id.clone(),
            agent_name: ev.agent_name.clone(),
            action,
            summary,
            timestamp: ev.timestamp.to_rfc3339(),
        }
    }
}

fn build_mcp_status(state: &AppState) -> McpStatusDto {
    let running = state.mcp_server.is_running();
    let actual = state.mcp_server.actual_port();
    let port = if running && actual > 0 {
        actual
    } else {
        state.mcp_port
    };
    let live_url = state.mcp_server.url();
    let endpoint = if live_url.is_empty() {
        format!("ws://127.0.0.1:{}", port)
    } else {
        live_url
    };

    McpStatusDto {
        running,
        port,
        endpoint,
        connected_clients: state.mcp_server.connected_client_count(),
        discovery_file_path: McpServer::discovery_file_path(),
    }
}

#[tauri::command]
pub fn get_mcp_status(state: State<'_, AppState>) -> AppResult<McpStatusDto> {
    Ok(build_mcp_status(&state))
}

#[tauri::command]
pub fn set_mcp_enabled(enabled: bool, state: State<'_, AppState>) -> AppResult<McpStatusDto> {
    if enabled {
        if !state.mcp_server.is_running() && !state.mcp_server.start(state.mcp_port) {
            return Err(AppError::Network(
                "Failed to start embedded MCP WebSocket server".to_string(),
            ));
        }
    } else if state.mcp_server.is_running() {
        state.mcp_server.stop();
    }

    Ok(build_mcp_status(&state))
}

#[tauri::command]
pub fn install_mcp_agent_configs(state: State<'_, AppState>) -> AppResult<AgentInstallResult> {
    let port = if state.mcp_server.is_running() && state.mcp_server.actual_port() > 0 {
        state.mcp_server.actual_port()
    } else {
        state.mcp_port
    };
    Ok(McpAgentInstaller::install_all("", port))
}

#[tauri::command]
pub fn list_agent_activity(state: State<'_, AppState>) -> AppResult<Vec<AgentActivityDto>> {
    let events = state.handler.activity_events();
    Ok(events.iter().rev().map(AgentActivityDto::from).collect())
}
