use super::{authorize_write, check_read, err_text, ok_json, WriteAuthSpec};
use crate::security::ApprovalRiskLevel;
use crate::server::EnsembleMcpService;
use chrono::Utc;
use ensemble_core::lore::{LoreConflict, LoreEntity, LoreHistoryEvent, LorePlan, LoreReference};
use ensemble_core::lore_graph::{LoreGraph, LoreGraphNode};
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::CallToolResult;
use rmcp::{tool, tool_router};
use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tokio_util::sync::CancellationToken;

#[derive(Debug, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct GetLoreGraphArgs {
    /// Graph name (default: 'data').
    pub name: Option<String>,
    /// Whether to include the full .grph language grammar guide (default: true).
    pub include_grammar: Option<bool>,
}

#[derive(Debug, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct UpdateLoreGraphArgs {
    /// Complete .grph DSL source code to compile into the story's narrative graph.
    pub dsl: String,
    /// Graph name (default: 'data').
    pub name: Option<String>,
    /// Whether to trigger automatic node layout (default: false).
    pub auto_layout: Option<bool>,
    /// Optional AI model identifier.
    pub model: Option<String>,
}

#[derive(Debug, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct AddLoreNodeArgs {
    /// Unique node identifier.
    pub id: String,
    /// Display label of the node.
    pub label: String,
    /// Narrative entity type ('character', 'location', 'event', 'item', 'faction', 'concept', 'plot_point').
    #[serde(rename = "type")]
    pub node_type: Option<String>,
    /// X coordinate on the visual canvas.
    pub x: Option<f64>,
    /// Y coordinate on the visual canvas.
    pub y: Option<f64>,
    pub width: Option<f64>,
    pub height: Option<f64>,
    /// Node shape ('rounded', 'box', 'diamond', 'ellipse', 'cylinder', 'hexagon').
    pub shape: Option<String>,
    /// Hex or CSS color string.
    pub color: Option<String>,
    /// Optional entity ID link in lore_data.json.
    pub lore_id: Option<String>,
    pub notes: Option<String>,
    pub graph_name: Option<String>,
    pub model: Option<String>,
}

#[derive(Debug, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ConnectLoreNodesArgs {
    pub from_node_id: String,
    pub to_node_id: String,
    /// Arrow style ('->', '<->', '--', '-x').
    pub arrow: Option<String>,
    pub label: Option<String>,
    /// Line style ('solid', 'dashed', 'dotted', 'thick').
    pub style: Option<String>,
    pub color: Option<String>,
    pub graph_name: Option<String>,
    pub model: Option<String>,
}

#[derive(Debug, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct MoveLoreNodeArgs {
    pub node_id: String,
    pub x: f64,
    pub y: f64,
    pub graph_name: Option<String>,
    pub model: Option<String>,
}

#[derive(Debug, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct GetLoreDataArgs {
    /// Lore section ('all', 'entities', 'history', 'conflicts', 'resolved', 'plans', 'references').
    pub section: Option<String>,
    /// Optional search query filter.
    pub query: Option<String>,
}

#[derive(Debug, Deserialize, Serialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct ManageLoreDataArgs {
    /// Action ('add_entity', 'update_entity', 'remove_entity', 'add_history', 'update_history', 'remove_history', 'add_conflict', 'update_conflict', 'resolve_conflict', 'add_plan', 'update_plan', 'remove_plan', 'add_reference', 'update_reference', 'remove_reference', 'remove_graph').
    pub action: String,
    pub id: Option<String>,
    pub name: Option<String>,
    pub graph_name: Option<String>,
    pub category: Option<String>,
    pub description: Option<String>,
    pub summary: Option<String>,
    pub impact: Option<String>,
    pub source: Option<String>,
    pub citation: Option<String>,
    pub applicability: Option<String>,
    pub notes: Option<String>,
    pub lore_thread: Option<String>,
    pub thread: Option<String>,
    pub tags: Option<Vec<String>>,
    pub title: Option<String>,
    pub era_or_date: Option<String>,
    pub story_chapter: Option<i32>,
    pub chapter_index: Option<i32>,
    pub chapter: Option<i32>,
    pub severity: Option<String>,
    pub status: Option<String>,
    pub chapter_a: Option<i32>,
    pub chapter_b: Option<i32>,
    pub conflict_id: Option<String>,
    pub resolution: Option<String>,
    pub canon_ruling: Option<String>,
    pub target_chapter: Option<i32>,
    pub needed_follow_ups: Option<Vec<String>>,
    pub model: Option<String>,
}

#[tool_router(router = lore_tool_router, vis = "pub(crate)")]
impl EnsembleMcpService {
    #[tool(
        description = "Retrieves the story lore and narrative graph in .grph DSL syntax and structured JSON."
    )]
    async fn get_lore_graph(&self, Parameters(args): Parameters<GetLoreGraphArgs>) -> CallToolResult {
        if let Err(err) = check_read(self, "get_lore_graph") {
            return err;
        }
        let ws = self.handler.workspace();
        let guard = ws.lock();
        let Some(proj) = guard.project.as_ref() else {
            return err_text("No project is currently open in Ensemble.");
        };

        let graph_name = args.name.as_deref().unwrap_or("data").trim();
        let include_grammar = args.include_grammar.unwrap_or(true);
        let Some(graph) = proj.lore.graph(graph_name) else {
            return err_text(format!("Lore graph '{}' not found in project.", graph_name));
        };

        let mut data = json!({
            "name": graph_name,
            "title": graph.title,
            "direction": graph.direction,
            "nodeCount": graph.nodes.len(),
            "connectorCount": graph.connectors.len(),
            "boxCount": graph.boxes.len(),
            "followupCount": graph.followups.len(),
            "rawDsl": graph.to_dsl(),
            "magicHeaderValid": true,
            "magicHeaderHex": "89 47 52 50 48 01 0D 0A",
            "graphStructure": graph.to_json()
        });
        if include_grammar {
            data["grammarSpecification"] =
                Value::String(LoreGraph::dsl_grammar_specification().to_string());
        }

        ok_json(data)
    }

    #[tool(
        description = "Replaces or updates the .grph narrative graph DSL after validating syntax and references."
    )]
    async fn update_lore_graph(
        &self,
        Parameters(args): Parameters<UpdateLoreGraphArgs>,
        cancel: CancellationToken,
    ) -> CallToolResult {
        if args.dsl.trim().is_empty() {
            return err_text("Missing required 'dsl' parameter.");
        }
        let graph_name = args.name.as_deref().unwrap_or("data").trim().to_string();
        let mut target_graph = LoreGraph::new();
        if let Err(err) = target_graph.from_dsl(&args.dsl) {
            return err_text(format!(".grph DSL syntax error: {}", err));
        }
        if args.auto_layout.unwrap_or(false) {
            target_graph.auto_layout();
        }

        {
            let ws = self.handler.workspace();
            let guard = ws.lock();
            if guard.project.is_none() {
                return err_text("No project is currently open in Ensemble.");
            }
        }

        let raw_params = serde_json::to_value(&args).unwrap_or_else(|_| json!({}));
        if let Err(err) = authorize_write(
            self,
            WriteAuthSpec {
                tool_name: "update_lore_graph".to_string(),
                plain_action_summary: format!("Replace lore graph '{}'", graph_name),
                target_label: format!("lore/graphs/{}.grph", graph_name),
                impact_summary: format!(
                    "Updates graph with {} node(s) and {} connector(s)",
                    target_graph.nodes.len(),
                    target_graph.connectors.len()
                ),
                has_unsaved_edits: false,
                risk_level: ApprovalRiskLevel::Normal,
                diff_preview: target_graph.to_dsl(),
                raw_params,
            },
            cancel,
        )
        .await
        {
            return err;
        }

        let caller = self.caller_session();
        let caller_model = self.resolve_caller_model(args.model.as_deref());
        let node_count = target_graph.nodes.len();
        let conn_count = target_graph.connectors.len();
        let box_count = target_graph.boxes.len();

        {
            let ws = self.handler.workspace();
            let mut guard = ws.lock();
            let Some(proj) = guard.project.as_mut() else {
                return err_text("No project is currently open in Ensemble.");
            };
            if graph_name.is_empty() || graph_name == "data" {
                proj.lore.default_graph = target_graph;
            } else {
                proj.lore.named_graphs.insert(graph_name.clone(), target_graph);
            }
            proj.mark_dirty_by(&caller.name);
            proj.agentic_data.append_history_entry(
                &caller.name,
                &caller_model,
                &caller.role,
                "update_lore_graph",
                &format!(
                    "Updated lore graph '{}' with {} nodes and {} connectors.",
                    graph_name, node_count, conn_count
                ),
                -1,
                0,
                "",
            );
        }

        self.handler.notify_ui_refresh();
        ok_json(json!({
            "success": true,
            "name": graph_name,
            "nodeCount": node_count,
            "connectorCount": conn_count,
            "boxCount": box_count,
            "message": format!("Lore graph '{}' updated successfully.", graph_name)
        }))
    }

    #[tool(description = "Adds or updates a node in the story's visual lore graph.")]
    async fn add_lore_node(
        &self,
        Parameters(args): Parameters<AddLoreNodeArgs>,
        cancel: CancellationToken,
    ) -> CallToolResult {
        let id = args.id.trim().to_string();
        if id.is_empty() {
            return err_text("Missing required 'id' parameter for lore node.");
        }
        let graph_name = args.graph_name.as_deref().unwrap_or("data").trim().to_string();

        if let Some(ref t) = args.node_type {
            if !LoreGraph::is_valid_node_type(t.trim()) {
                return err_text(format!(
                    "Invalid node type '{}'. Valid types are character, location, event, item, faction, concept, plot_point.",
                    t.trim()
                ));
            }
        }
        if let Some(ref s) = args.shape {
            if !LoreGraph::is_valid_node_shape(s.trim()) {
                return err_text(format!(
                    "Invalid node shape '{}'. Valid shapes are box, rounded, diamond, ellipse, cylinder, hexagon.",
                    s.trim()
                ));
            }
        }
        if let Some(ref c) = args.color {
            if !LoreGraph::is_valid_hex_or_named_color(c.trim()) {
                return err_text(format!(
                    "Invalid node color '{}'. Must be a valid hex color or CSS color name.",
                    c.trim()
                ));
            }
        }

        {
            let ws = self.handler.workspace();
            let guard = ws.lock();
            let Some(proj) = guard.project.as_ref() else {
                return err_text("No project is currently open in Ensemble.");
            };
            if proj.lore.graph(&graph_name).is_none() {
                return err_text(format!("Lore graph '{}' not found.", graph_name));
            }
        }

        let raw_params = serde_json::to_value(&args).unwrap_or_else(|_| json!({}));
        if let Err(err) = authorize_write(
            self,
            WriteAuthSpec {
                tool_name: "add_lore_node".to_string(),
                plain_action_summary: format!("Upsert lore node '{}' ('{}')", id, args.label.trim()),
                target_label: format!("{}:{}", graph_name, id),
                impact_summary: "Adds or updates a node on the story lore graph".to_string(),
                has_unsaved_edits: false,
                risk_level: ApprovalRiskLevel::Normal,
                diff_preview: serde_json::to_string_pretty(&raw_params).unwrap_or_default(),
                raw_params,
            },
            cancel,
        )
        .await
        {
            return err;
        }

        let caller = self.caller_session();
        let caller_model = self.resolve_caller_model(args.model.as_deref());

        let (out_label, out_type, out_x, out_y) = {
            let ws = self.handler.workspace();
            let mut guard = ws.lock();
            let Some(proj) = guard.project.as_mut() else {
                return err_text("No project is currently open in Ensemble.");
            };
            let Some(graph) = proj.lore.graph_mut(&graph_name) else {
                return err_text(format!("Lore graph '{}' not found.", graph_name));
            };

            let mut node = graph.find_node(&id).cloned().unwrap_or_else(|| LoreGraphNode {
                id: id.clone(),
                ..Default::default()
            });
            let clean_label = args.label.trim();
            if !clean_label.is_empty() {
                node.label = clean_label.to_string();
            }
            if let Some(t) = args.node_type {
                node.node_type = t.trim().to_ascii_lowercase();
            }
            if let Some(x) = args.x {
                node.x = x;
            }
            if let Some(y) = args.y {
                node.y = y;
            }
            if let Some(w) = args.width {
                node.width = w;
            }
            if let Some(h) = args.height {
                node.height = h;
            }
            if let Some(s) = args.shape {
                node.shape = s.trim().to_ascii_lowercase();
            }
            if let Some(c) = args.color {
                node.color = c.trim().to_string();
            }
            if let Some(lid) = args.lore_id {
                node.lore_id = lid;
            }
            if let Some(notes) = args.notes {
                node.notes = notes;
            }

            let out = (node.label.clone(), node.node_type.clone(), node.x, node.y);
            graph.add_or_update_node(node);
            proj.mark_dirty_by(&caller.name);
            proj.agentic_data.append_history_entry(
                &caller.name,
                &caller_model,
                &caller.role,
                "add_lore_node",
                &format!("Added or updated lore node '{}' in '{}'.", id, graph_name),
                -1,
                0,
                "",
            );
            out
        };

        self.handler.notify_ui_refresh();
        ok_json(json!({
            "success": true,
            "nodeId": id,
            "label": out_label,
            "type": out_type,
            "pos": format!("({}, {})", out_x, out_y)
        }))
    }

    #[tool(description = "Creates or updates a relationship connector between two lore nodes.")]
    async fn connect_lore_nodes(
        &self,
        Parameters(args): Parameters<ConnectLoreNodesArgs>,
        cancel: CancellationToken,
    ) -> CallToolResult {
        let from_id = args.from_node_id.trim().to_string();
        let to_id = args.to_node_id.trim().to_string();
        if from_id.is_empty() || to_id.is_empty() {
            return err_text("Missing required 'fromNodeId' or 'toNodeId'.");
        }
        let graph_name = args.graph_name.as_deref().unwrap_or("data").trim().to_string();
        let arrow = args.arrow.as_deref().unwrap_or("->").trim().to_string();
        if !LoreGraph::is_valid_arrow_type(&arrow) {
            return err_text(format!(
                "Invalid connector arrow '{}'. Valid arrows are ->, <->, --, -x.",
                arrow
            ));
        }
        let style = args.style.as_deref().unwrap_or("solid").trim().to_string();
        if !LoreGraph::is_valid_connector_style(&style) {
            return err_text(format!(
                "Invalid connector style '{}'. Valid styles are solid, dashed, dotted, thick.",
                style
            ));
        }
        let color = args.color.as_deref().unwrap_or("#94a3b8").trim().to_string();
        if !LoreGraph::is_valid_hex_or_named_color(&color) {
            return err_text(format!(
                "Invalid connector color '{}'. Must be a valid hex color or CSS color name.",
                color
            ));
        }
        let label = args.label.clone().unwrap_or_default();

        {
            let ws = self.handler.workspace();
            let guard = ws.lock();
            let Some(proj) = guard.project.as_ref() else {
                return err_text("No project is currently open in Ensemble.");
            };
            let Some(graph) = proj.lore.graph(&graph_name) else {
                return err_text(format!("Lore graph '{}' not found.", graph_name));
            };
            if graph.find_node(&from_id).is_none() {
                return err_text(format!("Source node '{}' not found in graph.", from_id));
            }
            if graph.find_node(&to_id).is_none() {
                return err_text(format!("Target node '{}' not found in graph.", to_id));
            }
        }

        let raw_params = serde_json::to_value(&args).unwrap_or_else(|_| json!({}));
        if let Err(err) = authorize_write(
            self,
            WriteAuthSpec {
                tool_name: "connect_lore_nodes".to_string(),
                plain_action_summary: format!("Connect '{}' {} '{}'", from_id, arrow, to_id),
                target_label: format!("{}:{}->{}", graph_name, from_id, to_id),
                impact_summary: "Adds a connector between two lore nodes".to_string(),
                has_unsaved_edits: false,
                risk_level: ApprovalRiskLevel::Normal,
                diff_preview: serde_json::to_string_pretty(&raw_params).unwrap_or_default(),
                raw_params,
            },
            cancel,
        )
        .await
        {
            return err;
        }

        let caller = self.caller_session();
        let caller_model = self.resolve_caller_model(args.model.as_deref());

        {
            let ws = self.handler.workspace();
            let mut guard = ws.lock();
            let Some(proj) = guard.project.as_mut() else {
                return err_text("No project is currently open in Ensemble.");
            };
            let Some(graph) = proj.lore.graph_mut(&graph_name) else {
                return err_text(format!("Lore graph '{}' not found.", graph_name));
            };
            graph.connect_nodes(&from_id, &to_id, &arrow, &label, &style, &color);
            proj.mark_dirty_by(&caller.name);
            proj.agentic_data.append_history_entry(
                &caller.name,
                &caller_model,
                &caller.role,
                "connect_lore_nodes",
                &format!("Connected '{}' {} '{}' in '{}'.", from_id, arrow, to_id, graph_name),
                -1,
                0,
                "",
            );
        }

        self.handler.notify_ui_refresh();
        ok_json(json!({
            "success": true,
            "fromNodeId": from_id,
            "toNodeId": to_id,
            "arrow": arrow,
            "label": label
        }))
    }

    #[tool(description = "Moves a node on the story's visual lore graph to new (x, y) coordinates.")]
    async fn move_lore_node(
        &self,
        Parameters(args): Parameters<MoveLoreNodeArgs>,
        cancel: CancellationToken,
    ) -> CallToolResult {
        let node_id = args.node_id.trim().to_string();
        if node_id.is_empty() {
            return err_text("Missing required 'nodeId'.");
        }
        let graph_name = args.graph_name.as_deref().unwrap_or("data").trim().to_string();

        {
            let ws = self.handler.workspace();
            let guard = ws.lock();
            let Some(proj) = guard.project.as_ref() else {
                return err_text("No project is currently open in Ensemble.");
            };
            let Some(graph) = proj.lore.graph(&graph_name) else {
                return err_text(format!("Lore graph '{}' not found.", graph_name));
            };
            if graph.find_node(&node_id).is_none() {
                return err_text(format!(
                    "Node '{}' not found in graph '{}'.",
                    node_id, graph_name
                ));
            }
        }

        let raw_params = serde_json::to_value(&args).unwrap_or_else(|_| json!({}));
        if let Err(err) = authorize_write(
            self,
            WriteAuthSpec {
                tool_name: "move_lore_node".to_string(),
                plain_action_summary: format!("Move lore node '{}' to ({}, {})", node_id, args.x, args.y),
                target_label: format!("{}:{}", graph_name, node_id),
                impact_summary: "Moves node coordinates on the lore graph canvas".to_string(),
                has_unsaved_edits: false,
                risk_level: ApprovalRiskLevel::Normal,
                diff_preview: serde_json::to_string_pretty(&raw_params).unwrap_or_default(),
                raw_params,
            },
            cancel,
        )
        .await
        {
            return err;
        }

        let caller = self.caller_session();
        let caller_model = self.resolve_caller_model(args.model.as_deref());

        {
            let ws = self.handler.workspace();
            let mut guard = ws.lock();
            let Some(proj) = guard.project.as_mut() else {
                return err_text("No project is currently open in Ensemble.");
            };
            let Some(graph) = proj.lore.graph_mut(&graph_name) else {
                return err_text(format!("Lore graph '{}' not found.", graph_name));
            };
            graph.update_node_position(&node_id, args.x, args.y);
            proj.mark_dirty_by(&caller.name);
            proj.agentic_data.append_history_entry(
                &caller.name,
                &caller_model,
                &caller.role,
                "move_lore_node",
                &format!(
                    "Moved lore node '{}' to ({}, {}) in '{}'.",
                    node_id, args.x, args.y, graph_name
                ),
                -1,
                0,
                "",
            );
        }

        self.handler.notify_ui_refresh();
        ok_json(json!({
            "success": true,
            "nodeId": node_id,
            "newX": args.x,
            "newY": args.y
        }))
    }

    #[tool(
        description = "Retrieves structured story lore (entities, history, conflicts, resolved conflicts, plans, references)."
    )]
    async fn get_lore_data(&self, Parameters(args): Parameters<GetLoreDataArgs>) -> CallToolResult {
        if let Err(err) = check_read(self, "get_lore_data") {
            return err;
        }
        let ws = self.handler.workspace();
        let guard = ws.lock();
        let Some(proj) = guard.project.as_ref() else {
            return err_text("No project is currently open in Ensemble.");
        };

        let section = args
            .section
            .as_deref()
            .unwrap_or("all")
            .to_ascii_lowercase();
        let query = args.query.as_deref().unwrap_or("").to_ascii_lowercase();
        let lore = &proj.lore;
        let mut result = serde_json::Map::new();

        if section == "all" || section == "entities" {
            let arr: Vec<Value> = lore
                .entities
                .iter()
                .filter(|e| {
                    query.is_empty()
                        || e.name.to_ascii_lowercase().contains(&query)
                        || e.description.to_ascii_lowercase().contains(&query)
                        || e.id.to_ascii_lowercase().contains(&query)
                })
                .map(|e| {
                    json!({
                        "id": e.id,
                        "name": e.name,
                        "category": e.category,
                        "description": e.description,
                        "tags": e.tags,
                        "associatedCharacters": e.associated_characters,
                        "chaptersReferenced": e.chapters_referenced
                    })
                })
                .collect();
            result.insert("entities".to_string(), Value::Array(arr));
        }

        if section == "all" || section == "history" {
            let arr: Vec<Value> = lore
                .history_events
                .iter()
                .filter(|h| {
                    query.is_empty()
                        || h.title.to_ascii_lowercase().contains(&query)
                        || h.summary.to_ascii_lowercase().contains(&query)
                })
                .map(|h| {
                    json!({
                        "id": h.id,
                        "eraOrDate": h.era_or_date,
                        "title": h.title,
                        "storyChapter": h.story_chapter,
                        "summary": h.summary,
                        "impact": h.impact,
                        "involvedEntities": h.involved_entities
                    })
                })
                .collect();
            result.insert("historyEvents".to_string(), Value::Array(arr));
        }

        if section == "all" || section == "conflicts" {
            let arr: Vec<Value> = lore
                .conflicts
                .iter()
                .filter(|c| {
                    query.is_empty()
                        || c.title.to_ascii_lowercase().contains(&query)
                        || c.description.to_ascii_lowercase().contains(&query)
                })
                .map(|c| {
                    json!({
                        "id": c.id,
                        "title": c.title,
                        "severity": c.severity,
                        "status": c.status,
                        "chapterA": c.chapter_a,
                        "chapterB": c.chapter_b,
                        "description": c.description,
                        "detectedBy": c.detected_by
                    })
                })
                .collect();
            result.insert("conflicts".to_string(), Value::Array(arr));
        }

        if section == "all" || section == "resolved" {
            let arr: Vec<Value> = lore
                .resolved_conflicts
                .iter()
                .filter(|r| {
                    query.is_empty()
                        || r.title.to_ascii_lowercase().contains(&query)
                        || r.resolution.to_ascii_lowercase().contains(&query)
                })
                .map(|r| {
                    json!({
                        "id": r.id,
                        "title": r.title,
                        "resolution": r.resolution,
                        "canonRuling": r.canon_ruling,
                        "resolvedBy": r.resolved_by
                    })
                })
                .collect();
            result.insert("resolvedConflicts".to_string(), Value::Array(arr));
        }

        if section == "all" || section == "plans" {
            let arr: Vec<Value> = lore
                .plans
                .iter()
                .filter(|p| {
                    query.is_empty()
                        || p.title.to_ascii_lowercase().contains(&query)
                        || p.description.to_ascii_lowercase().contains(&query)
                })
                .map(|p| {
                    json!({
                        "id": p.id,
                        "title": p.title,
                        "targetChapter": p.target_chapter,
                        "status": p.status,
                        "description": p.description,
                        "loreThread": p.lore_thread,
                        "neededFollowUps": p.needed_follow_ups
                    })
                })
                .collect();
            result.insert("plans".to_string(), Value::Array(arr));
        }

        if section == "all" || section == "references" {
            let arr: Vec<Value> = lore
                .references
                .iter()
                .filter(|rf| {
                    query.is_empty()
                        || rf.title.to_ascii_lowercase().contains(&query)
                        || rf.source.to_ascii_lowercase().contains(&query)
                })
                .map(|rf| {
                    json!({
                        "id": rf.id,
                        "title": rf.title,
                        "source": rf.source,
                        "citation": rf.citation,
                        "applicability": rf.applicability,
                        "notes": rf.notes
                    })
                })
                .collect();
            result.insert("references".to_string(), Value::Array(arr));
        }

        result.insert("archiveDirectory".to_string(), json!("lore/"));
        ok_json(Value::Object(result))
    }

    #[tool(
        description = "Performs CRUD actions on lore entities, history events, conflicts, plans, references, and named graphs."
    )]
    async fn manage_lore_data(
        &self,
        Parameters(args): Parameters<ManageLoreDataArgs>,
        cancel: CancellationToken,
    ) -> CallToolResult {
        let action = args.action.trim().to_string();
        if action.is_empty() {
            return err_text("Missing required 'action' parameter.");
        }

        let is_destructive = matches!(
            action.as_str(),
            "remove_entity" | "remove_history" | "remove_plan" | "remove_reference" | "remove_graph"
        );

        let raw_params = serde_json::to_value(&args).unwrap_or_else(|_| json!({}));
        if let Err(err) = authorize_write(
            self,
            WriteAuthSpec {
                tool_name: "manage_lore_data".to_string(),
                plain_action_summary: format!("Run lore action '{}'", action),
                target_label: args
                    .id
                    .clone()
                    .or_else(|| args.conflict_id.clone())
                    .or_else(|| args.name.clone())
                    .unwrap_or_else(|| "lore/".to_string()),
                impact_summary: format!("Executes '{}' on project lore database", action),
                has_unsaved_edits: false,
                risk_level: if is_destructive {
                    ApprovalRiskLevel::Destructive
                } else {
                    ApprovalRiskLevel::Normal
                },
                diff_preview: serde_json::to_string_pretty(&raw_params).unwrap_or_default(),
                raw_params,
            },
            cancel,
        )
        .await
        {
            return err;
        }

        let caller = self.caller_session();
        let caller_model = self.resolve_caller_model(args.model.as_deref());

        let ws = self.handler.workspace();
        let mut guard = ws.lock();
        let Some(proj) = guard.project.as_mut() else {
            return err_text("No project is currently open in Ensemble.");
        };

        let lore = &mut proj.lore;
        let history_summary: String;
        let mut res = serde_json::Map::new();

        match action.as_str() {
            "add_entity" | "update_entity" => {
                let id = args.id.as_deref().unwrap_or("").trim();
                if id.is_empty() {
                    return err_text("Missing required 'id' parameter for entity.");
                }
                let mut ent = lore.find_entity(id).cloned().unwrap_or_else(|| LoreEntity {
                    id: id.to_string(),
                    created: Some(Utc::now()),
                    ..Default::default()
                });
                if let Some(ref name) = args.name {
                    ent.name = name.clone();
                }
                if let Some(ref cat) = args.category {
                    ent.category = cat.clone();
                }
                if let Some(ref desc) = args.description {
                    ent.description = desc.clone();
                }
                if let Some(ref tags) = args.tags {
                    ent.tags = tags.clone();
                }
                ent.modified = Some(Utc::now());
                history_summary = format!("Updated lore entity '{}'", ent.id);
                res.insert("entityId".to_string(), json!(ent.id));
                res.insert("name".to_string(), json!(ent.name));
                lore.add_or_update_entity(ent);
            }
            "remove_entity" => {
                let id = args.id.as_deref().unwrap_or("").trim();
                if id.is_empty() || !lore.remove_entity(id) {
                    return err_text(format!("Entity '{}' not found in lore database.", id));
                }
                history_summary = format!("Removed lore entity '{}'", id);
                res.insert("entityId".to_string(), json!(id));
            }
            "add_history" | "update_history" => {
                let id = args
                    .id
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .map(String::from)
                    .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
                let summary = args
                    .summary
                    .as_deref()
                    .or(args.description.as_deref())
                    .unwrap_or("")
                    .to_string();
                if summary.trim().is_empty() {
                    return err_text("Missing required 'summary' parameter for history event.");
                }
                let title = args
                    .title
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .map(String::from)
                    .unwrap_or_else(|| summary.chars().take(50).collect());
                let story_chapter = args
                    .story_chapter
                    .or(args.chapter_index)
                    .or(args.chapter)
                    .unwrap_or(-1);
                let ev = LoreHistoryEvent {
                    id: id.clone(),
                    era_or_date: args.era_or_date.clone().unwrap_or_default(),
                    title: title.clone(),
                    story_chapter,
                    summary: summary.clone(),
                    impact: args.impact.clone().unwrap_or_default(),
                    involved_entities: Vec::new(),
                };
                lore.add_or_update_history_event(ev);
                history_summary = format!("Added history event '{}' ('{}')", id, title);
                res.insert("historyId".to_string(), json!(id));
                res.insert("title".to_string(), json!(title));
            }
            "remove_history" => {
                let id = args.id.as_deref().unwrap_or("").trim();
                if id.is_empty() || !lore.remove_history_event(id) {
                    return err_text(format!("History event '{}' not found.", id));
                }
                history_summary = format!("Removed history event '{}'", id);
                res.insert("historyId".to_string(), json!(id));
            }
            "add_conflict" | "update_conflict" => {
                let id = args
                    .id
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .map(String::from)
                    .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
                let title = args.title.clone().unwrap_or_default();
                let conf = LoreConflict {
                    id: id.clone(),
                    title: title.clone(),
                    severity: args.severity.clone().unwrap_or_else(|| "medium".to_string()),
                    status: args.status.clone().unwrap_or_else(|| "open".to_string()),
                    chapter_a: args.chapter_a.unwrap_or(0),
                    chapter_b: args.chapter_b.unwrap_or(0),
                    description: args.description.clone().unwrap_or_default(),
                    detected_by: caller.name.clone(),
                    detected_at: Some(Utc::now()),
                };
                lore.add_or_update_conflict(conf);
                history_summary = format!("Logged lore conflict '{}' ('{}')", id, title);
                res.insert("conflictId".to_string(), json!(id));
            }
            "resolve_conflict" => {
                let conflict_id = args
                    .conflict_id
                    .as_deref()
                    .or(args.id.as_deref())
                    .unwrap_or("")
                    .trim();
                let resolution = args.resolution.as_deref().unwrap_or("").trim();
                if conflict_id.is_empty() || resolution.is_empty() {
                    return err_text("Missing 'conflictId' or 'resolution' parameter.");
                }
                let ruling = args.canon_ruling.as_deref().unwrap_or("");
                if !lore.resolve_conflict(conflict_id, resolution, ruling, &caller.name) {
                    return err_text(format!("Conflict '{}' not found.", conflict_id));
                }
                history_summary = format!("Resolved lore conflict '{}'", conflict_id);
                res.insert("conflictId".to_string(), json!(conflict_id));
                res.insert("resolution".to_string(), json!(resolution));
            }
            "add_plan" | "update_plan" => {
                let id = args
                    .id
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .map(String::from)
                    .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
                let plan = LorePlan {
                    id: id.clone(),
                    title: args.title.clone().unwrap_or_default(),
                    target_chapter: args
                        .target_chapter
                        .or(args.chapter_index)
                        .or(args.chapter)
                        .unwrap_or(0),
                    status: args.status.clone().unwrap_or_else(|| "planned".to_string()),
                    description: args.description.clone().unwrap_or_default(),
                    lore_thread: args
                        .lore_thread
                        .clone()
                        .or(args.thread.clone())
                        .or(args.category.clone())
                        .unwrap_or_default(),
                    notes: args.notes.clone().unwrap_or_default(),
                    needed_follow_ups: args.needed_follow_ups.clone().unwrap_or_default(),
                };
                history_summary = format!("Updated lore plan '{}'", id);
                lore.add_or_update_plan(plan);
                res.insert("planId".to_string(), json!(id));
            }
            "remove_plan" => {
                let id = args.id.as_deref().unwrap_or("").trim();
                if id.is_empty() || !lore.remove_plan(id) {
                    return err_text(format!("Plan '{}' not found.", id));
                }
                history_summary = format!("Removed lore plan '{}'", id);
                res.insert("planId".to_string(), json!(id));
            }
            "add_reference" | "update_reference" => {
                let id = args
                    .id
                    .as_deref()
                    .filter(|s| !s.trim().is_empty())
                    .map(String::from)
                    .unwrap_or_else(|| uuid::Uuid::new_v4().to_string());
                let rf = LoreReference {
                    id: id.clone(),
                    title: args.title.clone().unwrap_or_default(),
                    source: args.source.clone().unwrap_or_default(),
                    citation: args.citation.clone().unwrap_or_default(),
                    applicability: args.applicability.clone().unwrap_or_default(),
                    notes: args.notes.clone().or(args.description.clone()).unwrap_or_default(),
                };
                history_summary = format!("Updated lore reference '{}'", id);
                lore.add_or_update_reference(rf);
                res.insert("referenceId".to_string(), json!(id));
            }
            "remove_reference" => {
                let id = args.id.as_deref().unwrap_or("").trim();
                if id.is_empty() || !lore.remove_reference(id) {
                    return err_text(format!("Reference '{}' not found.", id));
                }
                history_summary = format!("Removed lore reference '{}'", id);
                res.insert("referenceId".to_string(), json!(id));
            }
            "remove_graph" => {
                let graph_name = args
                    .name
                    .as_deref()
                    .or(args.graph_name.as_deref())
                    .or(args.id.as_deref())
                    .unwrap_or("")
                    .trim();
                if graph_name.is_empty() {
                    return err_text("Missing graph name for remove_graph.");
                }
                if graph_name == "data" {
                    lore.default_graph.clear();
                    history_summary = "Reset primary lore graph 'data'".to_string();
                } else if lore.named_graphs.remove(graph_name).is_some() {
                    history_summary = format!("Removed lore graph '{}'", graph_name);
                } else {
                    return err_text(format!("Lore graph '{}' not found.", graph_name));
                }
                res.insert("name".to_string(), json!(graph_name));
            }
            other => {
                return err_text(format!("Unknown lore management action '{}'.", other));
            }
        }

        res.insert("success".to_string(), json!(true));
        res.insert("action".to_string(), json!(action));
        res.insert("entityCount".to_string(), json!(lore.entities.len()));
        res.insert("conflictCount".to_string(), json!(lore.conflicts.len()));
        res.insert("planCount".to_string(), json!(lore.plans.len()));
        res.insert("referenceCount".to_string(), json!(lore.references.len()));
        res.insert("historyCount".to_string(), json!(lore.history_events.len()));

        proj.mark_dirty_by(&caller.name);
        proj.agentic_data.append_history_entry(
            &caller.name,
            &caller_model,
            &caller.role,
            "manage_lore_data",
            &history_summary,
            -1,
            0,
            "",
        );
        drop(guard);

        self.handler.notify_ui_refresh();
        ok_json(Value::Object(res))
    }
}
