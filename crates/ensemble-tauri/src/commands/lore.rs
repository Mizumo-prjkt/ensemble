use crate::error::{AppError, AppResult};
use crate::state::AppState;
use ensemble_core::{LoreEntity, LoreGraph, LoreHistoryEvent, LoreManager};
use serde::Serialize;
use tauri::State;
use uuid::Uuid;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoreEntityDto {
    pub id: String,
    pub name: String,
    pub category: String,
    pub description: String,
    pub tags: Vec<String>,
    pub associated_characters: Vec<String>,
    pub chapters_referenced: Vec<i32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoreHistoryEventDto {
    pub id: String,
    pub title: String,
    pub era_or_date: String,
    pub summary: String,
    pub impact: String,
    pub involved_entities: Vec<String>,
    pub story_chapter: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoreConflictDto {
    pub id: String,
    pub title: String,
    pub description: String,
    pub severity: String,
    pub status: String,
    pub chapter_a: i32,
    pub chapter_b: i32,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoreGraphNodeDto {
    pub id: String,
    pub label: String,
    pub node_type: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub color: String,
    pub notes: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoreGraphConnectorDto {
    pub from_id: String,
    pub to_id: String,
    pub label: String,
    pub style: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoreGraphDto {
    pub title: String,
    pub nodes: Vec<LoreGraphNodeDto>,
    pub connectors: Vec<LoreGraphConnectorDto>,
    pub raw_dsl: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoreWorkspaceDto {
    pub entities: Vec<LoreEntityDto>,
    pub history_events: Vec<LoreHistoryEventDto>,
    pub conflicts: Vec<LoreConflictDto>,
    pub graph: LoreGraphDto,
}

fn map_lore_workspace(lore: &LoreManager) -> LoreWorkspaceDto {
    let entities = lore
        .entities
        .iter()
        .map(|e| LoreEntityDto {
            id: e.id.clone(),
            name: e.name.clone(),
            category: e.category.clone(),
            description: e.description.clone(),
            tags: e.tags.clone(),
            associated_characters: e.associated_characters.clone(),
            chapters_referenced: e.chapters_referenced.clone(),
        })
        .collect();

    let history_events = lore
        .history_events
        .iter()
        .map(|h| LoreHistoryEventDto {
            id: h.id.clone(),
            title: h.title.clone(),
            era_or_date: h.era_or_date.clone(),
            summary: h.summary.clone(),
            impact: h.impact.clone(),
            involved_entities: h.involved_entities.clone(),
            story_chapter: h.story_chapter,
        })
        .collect();

    let conflicts = lore
        .conflicts
        .iter()
        .map(|c| LoreConflictDto {
            id: c.id.clone(),
            title: c.title.clone(),
            description: c.description.clone(),
            severity: c.severity.clone(),
            status: c.status.clone(),
            chapter_a: c.chapter_a,
            chapter_b: c.chapter_b,
        })
        .collect();

    let g = &lore.default_graph;
    let nodes = g
        .nodes
        .iter()
        .map(|n| LoreGraphNodeDto {
            id: n.id.clone(),
            label: n.label.clone(),
            node_type: n.node_type.clone(),
            x: n.x,
            y: n.y,
            width: n.width,
            height: n.height,
            color: n.color.clone(),
            notes: n.notes.clone(),
        })
        .collect();

    let connectors = g
        .connectors
        .iter()
        .map(|c| LoreGraphConnectorDto {
            from_id: c.from_node_id.clone(),
            to_id: c.to_node_id.clone(),
            label: c.label.clone(),
            style: c.arrow_type.clone(),
        })
        .collect();

    LoreWorkspaceDto {
        entities,
        history_events,
        conflicts,
        graph: LoreGraphDto {
            title: g.title.clone(),
            nodes,
            connectors,
            raw_dsl: g.to_dsl(),
        },
    }
}

#[tauri::command]
pub fn get_lore_workspace(state: State<'_, AppState>) -> AppResult<LoreWorkspaceDto> {
    state
        .handler
        .with_project(|proj| map_lore_workspace(&proj.lore))
        .ok_or(AppError::NoActiveProject)
}

#[tauri::command]
pub fn add_lore_entity(
    name: String,
    category: String,
    description: String,
    tags: Vec<String>,
    state: State<'_, AppState>,
) -> AppResult<LoreWorkspaceDto> {
    let trimmed_name = name.trim();
    if trimmed_name.is_empty() {
        return Err(AppError::Validation(
            "Lore entity name cannot be empty".to_string(),
        ));
    }

    let clean_category = if category.trim().is_empty() {
        "Concept".to_string()
    } else {
        category.trim().to_string()
    };

    let clean_tags: Vec<String> = tags
        .into_iter()
        .map(|t| t.trim().to_string())
        .filter(|t| !t.is_empty())
        .collect();

    let entity = LoreEntity {
        id: format!("ent-{}", &Uuid::new_v4().simple().to_string()[..12]),
        name: trimmed_name.to_string(),
        category: clean_category,
        description: description.trim().to_string(),
        tags: clean_tags,
        ..Default::default()
    };

    state
        .handler
        .with_project_mut(|proj| {
            proj.lore.add_or_update_entity(entity);
            proj.mark_dirty_by("user");
            map_lore_workspace(&proj.lore)
        })
        .ok_or(AppError::NoActiveProject)
}

#[tauri::command]
pub fn delete_lore_entity(id: String, state: State<'_, AppState>) -> AppResult<LoreWorkspaceDto> {
    state
        .handler
        .with_project_mut(|proj| {
            if proj.lore.remove_entity(&id) {
                proj.mark_dirty_by("user");
            }
            map_lore_workspace(&proj.lore)
        })
        .ok_or(AppError::NoActiveProject)
}

#[tauri::command]
pub fn add_lore_history_event(
    title: String,
    era_or_date: String,
    summary: String,
    impact: String,
    state: State<'_, AppState>,
) -> AppResult<LoreWorkspaceDto> {
    let trimmed_title = title.trim();
    if trimmed_title.is_empty() {
        return Err(AppError::Validation(
            "History event title cannot be empty".to_string(),
        ));
    }

    state
        .handler
        .with_project_mut(|proj| {
            let event = LoreHistoryEvent {
                id: format!("hist-{}", &Uuid::new_v4().simple().to_string()[..12]),
                title: trimmed_title.to_string(),
                era_or_date: era_or_date.trim().to_string(),
                summary: summary.trim().to_string(),
                impact: impact.trim().to_string(),
                story_chapter: (proj.active_chapter_index + 1) as i32,
                ..Default::default()
            };
            proj.lore.add_or_update_history_event(event);
            proj.mark_dirty_by("user");
            map_lore_workspace(&proj.lore)
        })
        .ok_or(AppError::NoActiveProject)
}

#[tauri::command]
pub fn update_lore_graph_dsl(
    dsl: String,
    state: State<'_, AppState>,
) -> AppResult<LoreWorkspaceDto> {
    let mut parsed_graph = LoreGraph::new();
    parsed_graph
        .from_dsl(&dsl)
        .map_err(AppError::Validation)?;

    state
        .handler
        .with_project_mut(|proj| {
            proj.lore.default_graph = parsed_graph;
            proj.mark_dirty_by("user");
            map_lore_workspace(&proj.lore)
        })
        .ok_or(AppError::NoActiveProject)
}
