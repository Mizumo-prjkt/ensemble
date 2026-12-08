use crate::error::{AppError, AppResult};
use crate::state::{AppState, DeletedChapterEntry, RecentProjectEntry};
use ensemble_core::{Ao3Project, Chapter, ProjectSerializer};
use ensemble_mcp::McpWorkspaceState;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterSummaryDto {
    pub id: String,
    pub title: String,
    pub order: i32,
    pub word_count: usize,
    pub unloaded: bool,
    pub dirty: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterDetailDto {
    pub id: String,
    pub index: usize,
    pub title: String,
    pub html: String,
    pub word_count: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMetadataDto {
    pub title: String,
    pub author: String,
    pub rating: String,
    pub archive_warnings: Vec<String>,
    pub categories: Vec<String>,
    pub fandoms: Vec<String>,
    pub relationships: Vec<String>,
    pub characters: Vec<String>,
    pub tags: Vec<String>,
    pub created_date: String,
    pub modified_date: String,
    pub last_modified_by: String,
    pub file_path: String,
    pub dirty: bool,
    pub is_legacy_format: bool,
    pub work_skin_css: String,
    pub total_words: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct ProjectMetadataUpdateDto {
    #[serde(default)]
    pub title: Option<String>,
    #[serde(default)]
    pub author: Option<String>,
    #[serde(default)]
    pub rating: Option<String>,
    #[serde(default)]
    pub archive_warnings: Option<Vec<String>>,
    #[serde(default)]
    pub categories: Option<Vec<String>>,
    #[serde(default)]
    pub fandoms: Option<Vec<String>>,
    #[serde(default)]
    pub relationships: Option<Vec<String>>,
    #[serde(default)]
    pub characters: Option<Vec<String>>,
    #[serde(default)]
    pub tags: Option<Vec<String>>,
    #[serde(default)]
    pub work_skin_css: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceStateDto {
    pub has_project: bool,
    pub metadata: Option<ProjectMetadataDto>,
    pub chapters: Vec<ChapterSummaryDto>,
    pub active_chapter_index: usize,
    pub active_chapter: Option<ChapterDetailDto>,
    pub recent_projects: Vec<RecentProjectEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DeletedChapterRestoreDto {
    pub restored_index: usize,
    pub title: String,
    pub workspace: WorkspaceStateDto,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotSummaryDto {
    pub hash: String,
    pub author: String,
    pub date: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SnapshotDiffDto {
    pub hash: String,
    pub diff_text: String,
}

fn build_workspace_state(ws: &mut McpWorkspaceState) -> WorkspaceStateDto {
    let recent_projects = AppState::load_recent_projects();
    let Some(proj) = ws.project.as_mut() else {
        ws.active_chapter_index = 0;
        return WorkspaceStateDto {
            has_project: false,
            metadata: None,
            chapters: Vec::new(),
            active_chapter_index: 0,
            active_chapter: None,
            recent_projects,
        };
    };

    let active_idx = if proj.chapters.is_empty() {
        0
    } else {
        proj.active_chapter_index.min(proj.chapters.len() - 1)
    };
    proj.active_chapter_index = active_idx;
    ws.active_chapter_index = active_idx;

    if let Some(active_ch) = proj.chapters.get_mut(active_idx) {
        active_ch.ensure_loaded();
    }

    let mut total_words = 0usize;
    let chapters = proj
        .chapters
        .iter()
        .map(|ch| {
            let wc = ch.word_count();
            total_words += wc;
            ChapterSummaryDto {
                id: ch.id_string(),
                title: ch.title.clone(),
                order: ch.order,
                word_count: wc,
                unloaded: ch.unloaded,
                dirty: ch.dirty_chapter,
            }
        })
        .collect();

    let active_chapter = proj.chapters.get(active_idx).map(|ch| ChapterDetailDto {
        id: ch.id_string(),
        index: active_idx,
        title: ch.title.clone(),
        html: ch.html.clone(),
        word_count: ch.word_count(),
    });

    let metadata = ProjectMetadataDto {
        title: proj.title.clone(),
        author: proj.author.clone(),
        rating: proj.rating.clone(),
        archive_warnings: proj.archive_warnings.clone(),
        categories: proj.categories.clone(),
        fandoms: proj.fandoms.clone(),
        relationships: proj.relationships.clone(),
        characters: proj.characters.clone(),
        tags: proj.tags.clone(),
        created_date: proj.created_date.to_rfc3339(),
        modified_date: proj.modified_date.to_rfc3339(),
        last_modified_by: proj.last_modified_by.clone(),
        file_path: proj.file_path.clone(),
        dirty: proj.dirty,
        is_legacy_format: proj.is_legacy_format,
        work_skin_css: proj.work_skin_css.clone(),
        total_words,
    };

    WorkspaceStateDto {
        has_project: true,
        metadata: Some(metadata),
        chapters,
        active_chapter_index: active_idx,
        active_chapter,
        recent_projects,
    }
}

fn parse_history_log(history_log: &str) -> Vec<SnapshotSummaryDto> {
    let mut entries = Vec::new();
    let mut current: Option<SnapshotSummaryDto> = None;

    for raw_line in history_log.lines() {
        let trimmed = raw_line.trim();
        if let Some(hash_part) = trimmed.strip_prefix("commit ") {
            if let Some(prev) = current.take() {
                if !prev.hash.is_empty() {
                    entries.push(prev);
                }
            }
            current = Some(SnapshotSummaryDto {
                hash: hash_part.trim().to_string(),
                author: "Unknown".to_string(),
                date: String::new(),
                message: String::new(),
            });
            continue;
        }

        if let Some(ref mut entry) = current {
            if let Some(author_part) = trimmed.strip_prefix("Author:") {
                entry.author = author_part.trim().to_string();
            } else if let Some(date_part) = trimmed.strip_prefix("Date:") {
                entry.date = date_part.trim().to_string();
            } else if !trimmed.is_empty() {
                if !entry.message.is_empty() {
                    entry.message.push(' ');
                }
                entry.message.push_str(trimmed);
            }
        }
    }

    if let Some(last) = current {
        if !last.hash.is_empty() {
            entries.push(last);
        }
    }

    entries
}

fn emit_workspace_updated(app_handle: &AppHandle) {
    let _ = app_handle.emit("workspace-updated", ());
}

#[tauri::command]
pub fn get_workspace_state(state: State<'_, AppState>) -> AppResult<WorkspaceStateDto> {
    let ws_arc = state.handler.workspace();
    let mut ws = ws_arc.lock();
    Ok(build_workspace_state(&mut ws))
}

#[tauri::command]
pub fn create_new_project(
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    state.handler.open_new_project();
    state.deleted_chapters_undo.lock().clear();

    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        build_workspace_state(&mut ws)
    };
    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub async fn open_project_file(
    path: String,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    let trimmed_path = path.trim().to_string();
    if trimmed_path.is_empty() {
        return Err(AppError::Validation(
            "Project file path cannot be empty".to_string(),
        ));
    }

    let load_path = PathBuf::from(&trimmed_path);
    let loaded_proj = tokio::task::spawn_blocking(move || -> AppResult<Ao3Project> {
        let mut proj = Ao3Project::new();
        let report = ProjectSerializer::load_with_validation(&load_path, &mut proj, None);
        if !report.success {
            return Err(AppError::Project(report.summary_error));
        }
        proj.dirty = false;
        proj.active_chapter_index = 0;
        proj.mark_all_chapters_saved();
        proj.offload_inactive_chapters();
        Ok(proj)
    })
    .await
    .map_err(|e| AppError::Project(format!("Background project load task failed: {}", e)))??;

    let title = loaded_proj.title.clone();
    let file_path = loaded_proj.file_path.clone();
    let chapter_count = loaded_proj.chapters.len();
    let total_words: usize = loaded_proj.chapters.iter().map(|c| c.word_count()).sum();

    AppState::record_recent_project(&file_path, &title, chapter_count, total_words);
    state.deleted_chapters_undo.lock().clear();

    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        ws.project = Some(loaded_proj);
        ws.active_chapter_index = 0;
        build_workspace_state(&mut ws)
    };

    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub async fn save_project(
    path: Option<String>,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    let (target_path, proj_snapshot) = {
        let ws_arc = state.handler.workspace();
        let ws = ws_arc.lock();
        let proj = ws.project.as_ref().ok_or(AppError::NoActiveProject)?;

        let resolved = match path {
            Some(ref p) if !p.trim().is_empty() => p.trim().to_string(),
            _ => proj.file_path.clone(),
        };
        if resolved.is_empty() {
            return Err(AppError::Validation(
                "No target file path specified for saving project".to_string(),
            ));
        }
        (resolved, proj.clone())
    };

    let save_path = target_path.clone();
    tokio::task::spawn_blocking(move || -> AppResult<()> {
        ProjectSerializer::save(Path::new(&save_path), &proj_snapshot)
            .map_err(AppError::Project)
    })
    .await
    .map_err(|e| AppError::Project(format!("Background project save task failed: {}", e)))??;

    let (title, chapter_count, total_words, dto) = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;
        proj.file_path = target_path.clone();
        proj.is_legacy_format = false;
        proj.mark_all_chapters_saved();

        let title = proj.title.clone();
        let chapter_count = proj.chapters.len();
        let total_words: usize = proj.chapters.iter().map(|c| c.word_count()).sum();
        let dto = build_workspace_state(&mut ws);
        (title, chapter_count, total_words, dto)
    };

    AppState::record_recent_project(&target_path, &title, chapter_count, total_words);

    // Re-read recentProjects after recording the newly saved file.
    let mut final_dto = dto;
    final_dto.recent_projects = AppState::load_recent_projects();

    emit_workspace_updated(&app_handle);
    Ok(final_dto)
}

#[tauri::command]
pub fn close_project_to_welcome(
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    state.handler.set_project(None);
    state.deleted_chapters_undo.lock().clear();

    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        build_workspace_state(&mut ws)
    };
    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub fn update_project_metadata(
    metadata: ProjectMetadataUpdateDto,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;

        if let Some(title) = metadata.title {
            let trimmed = title.trim();
            if trimmed.is_empty() {
                return Err(AppError::Validation(
                    "Work title cannot be empty".to_string(),
                ));
            }
            proj.title = trimmed.to_string();
        }
        if let Some(author) = metadata.author {
            proj.author = author.trim().to_string();
        }
        if let Some(rating) = metadata.rating {
            proj.rating = rating;
        }
        if let Some(archive_warnings) = metadata.archive_warnings {
            proj.archive_warnings = archive_warnings;
        }
        if let Some(categories) = metadata.categories {
            proj.categories = categories;
        }
        if let Some(fandoms) = metadata.fandoms {
            proj.fandoms = fandoms;
        }
        if let Some(relationships) = metadata.relationships {
            proj.relationships = relationships;
        }
        if let Some(characters) = metadata.characters {
            proj.characters = characters;
        }
        if let Some(tags) = metadata.tags {
            proj.tags = tags;
        }
        if let Some(work_skin_css) = metadata.work_skin_css {
            proj.work_skin_css = work_skin_css;
        }

        proj.mark_dirty_by("user");
        build_workspace_state(&mut ws)
    };

    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub fn update_work_skin_css(
    css: String,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;
        proj.work_skin_css = css;
        proj.mark_dirty_by("user");
        build_workspace_state(&mut ws)
    };

    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub fn select_chapter(
    index: usize,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;
        if index >= proj.chapters.len() {
            return Err(AppError::InvalidChapterIndex(index));
        }
        proj.switch_chapter_with_offload(index);
        ws.active_chapter_index = proj.active_chapter_index;
        build_workspace_state(&mut ws)
    };

    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub fn add_chapter(
    title: String,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;
        proj.add_chapter(title.trim());
        proj.offload_inactive_chapters();
        proj.mark_dirty_by("user");
        ws.active_chapter_index = proj.active_chapter_index;
        build_workspace_state(&mut ws)
    };

    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub fn rename_chapter(
    index: usize,
    title: String,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    let trimmed = title.trim().to_string();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Chapter title cannot be empty".to_string(),
        ));
    }

    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;
        let ch = proj
            .chapters
            .get_mut(index)
            .ok_or(AppError::InvalidChapterIndex(index))?;
        ch.title = trimmed;
        ch.dirty_chapter = true;
        proj.mark_dirty_by("user");
        build_workspace_state(&mut ws)
    };

    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub fn update_chapter_html(
    index: usize,
    html: String,
    state: State<'_, AppState>,
) -> AppResult<WorkspaceStateDto> {
    let ws_arc = state.handler.workspace();
    let mut ws = ws_arc.lock();
    let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;
    let ch = proj
        .chapters
        .get_mut(index)
        .ok_or(AppError::InvalidChapterIndex(index))?;

    ch.set_html_modified(html);
    proj.mark_dirty_by("user");
    Ok(build_workspace_state(&mut ws))
}

#[tauri::command]
pub fn delete_chapter(
    index: usize,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;

        let mut chapter_snapshot = proj
            .chapters
            .get(index)
            .ok_or(AppError::InvalidChapterIndex(index))?
            .clone();
        chapter_snapshot.ensure_loaded();

        {
            let mut undo = state.deleted_chapters_undo.lock();
            undo.push(DeletedChapterEntry {
                index,
                chapter: chapter_snapshot,
            });
        }

        proj.remove_chapter(index);
        proj.offload_inactive_chapters();
        proj.mark_dirty_by("user");
        ws.active_chapter_index = proj.active_chapter_index;
        build_workspace_state(&mut ws)
    };

    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub fn restore_deleted_chapter(
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<DeletedChapterRestoreDto> {
    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;

        let entry = state
            .deleted_chapters_undo
            .lock()
            .pop()
            .ok_or(AppError::NothingToUndo)?;

        let insert_at = entry.index.min(proj.chapters.len());
        let mut restored_chapter = entry.chapter;
        restored_chapter.ensure_loaded();
        restored_chapter.dirty_chapter = true;
        let title = restored_chapter.title.clone();

        proj.chapters.insert(insert_at, restored_chapter);
        for (i, ch) in proj.chapters.iter_mut().enumerate() {
            ch.order = i as i32;
        }
        proj.active_chapter_index = insert_at;
        proj.offload_inactive_chapters();
        proj.mark_dirty_by("user");
        ws.active_chapter_index = insert_at;

        DeletedChapterRestoreDto {
            restored_index: insert_at,
            title,
            workspace: build_workspace_state(&mut ws),
        }
    };

    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub fn duplicate_chapter(
    index: usize,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;
        let src = proj
            .chapters
            .get(index)
            .ok_or(AppError::InvalidChapterIndex(index))?;
        let dup_title = format!("{} (Copy)", src.title);
        let dup_html = src.html_for_save();
        let insert_at = index + 1;

        let mut new_ch = Chapter::with_id(Uuid::new_v4(), dup_title, insert_at as i32, dup_html);
        new_ch.dirty_chapter = true;
        proj.chapters.insert(insert_at, new_ch);
        for (i, ch) in proj.chapters.iter_mut().enumerate() {
            ch.order = i as i32;
        }
        proj.switch_chapter_with_offload(insert_at);
        proj.mark_dirty_by("user");
        ws.active_chapter_index = proj.active_chapter_index;
        build_workspace_state(&mut ws)
    };

    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub fn reorder_chapter(
    from_index: usize,
    to_index: usize,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<WorkspaceStateDto> {
    let dto = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;
        let len = proj.chapters.len();
        if from_index >= len {
            return Err(AppError::InvalidChapterIndex(from_index));
        }
        if to_index >= len {
            return Err(AppError::InvalidChapterIndex(to_index));
        }
        proj.move_chapter(from_index, to_index);
        proj.mark_dirty_by("user");
        ws.active_chapter_index = proj.active_chapter_index;
        build_workspace_state(&mut ws)
    };

    emit_workspace_updated(&app_handle);
    Ok(dto)
}

#[tauri::command]
pub fn list_snapshots(state: State<'_, AppState>) -> AppResult<Vec<SnapshotSummaryDto>> {
    let ws_arc = state.handler.workspace();
    let ws = ws_arc.lock();
    let proj = ws.project.as_ref().ok_or(AppError::NoActiveProject)?;
    Ok(parse_history_log(&proj.history_log))
}

#[tauri::command]
pub fn create_snapshot(
    message: String,
    state: State<'_, AppState>,
    app_handle: AppHandle,
) -> AppResult<SnapshotSummaryDto> {
    let snapshot = {
        let ws_arc = state.handler.workspace();
        let mut ws = ws_arc.lock();
        let proj = ws.project.as_mut().ok_or(AppError::NoActiveProject)?;

        let msg = if message.trim().is_empty() {
            "Manual snapshot".to_string()
        } else {
            message.trim().to_string()
        };
        let author = if proj.author.trim().is_empty() {
            "Anonymous".to_string()
        } else {
            proj.author.clone()
        };

        let hash = proj.append_history_commit(&author, &msg);
        proj.mark_dirty_by("user");

        parse_history_log(&proj.history_log)
            .into_iter()
            .find(|entry| entry.hash == hash)
            .unwrap_or(SnapshotSummaryDto {
                hash,
                author,
                date: chrono::Utc::now().to_rfc3339(),
                message: msg,
            })
    };

    emit_workspace_updated(&app_handle);
    Ok(snapshot)
}

#[tauri::command]
pub fn get_snapshot_diff(
    hash: String,
    state: State<'_, AppState>,
) -> AppResult<SnapshotDiffDto> {
    let trimmed_hash = hash.trim().to_string();
    if trimmed_hash.is_empty() {
        return Err(AppError::Validation(
            "Snapshot hash cannot be empty".to_string(),
        ));
    }

    let ws_arc = state.handler.workspace();
    let ws = ws_arc.lock();
    let proj = ws.project.as_ref().ok_or(AppError::NoActiveProject)?;

    let short: String = trimmed_hash.chars().take(12).collect();
    let diff_text = proj
        .snapshot_diffs
        .get(&trimmed_hash)
        .or_else(|| proj.snapshot_diffs.get(&short))
        .or_else(|| {
            proj.snapshot_diffs
                .iter()
                .find(|(k, _)| k.starts_with(&trimmed_hash))
                .map(|(_, v)| v)
        })
        .cloned()
        .unwrap_or_default();

    Ok(SnapshotDiffDto {
        hash: trimmed_hash,
        diff_text,
    })
}
