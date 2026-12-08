use crate::error::{AppError, AppResult};
use crate::state::{AppState, RecentProjectEntry};
use ensemble_core::{Ao3Project, Chapter};
use ensemble_net::{Ao3Client, Ao3FullWork};
use serde::Serialize;
use tauri::{AppHandle, Emitter, State};
use uuid::Uuid;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ao3AuthStatusDto {
    pub authenticated: bool,
    pub username: String,
    pub pseuds: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ao3WorkSummaryDto {
    pub work_id: i32,
    pub title: String,
    pub author: String,
    pub fandoms: Vec<String>,
    pub words: usize,
    pub chapters: String,
    pub is_draft: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Ao3WorkSkinDto {
    pub skin_id: i32,
    pub title: String,
    pub css_preview: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterSummaryDto {
    pub id: String,
    pub title: String,
    pub order: i32,
    pub word_count: usize,
    pub unloaded: bool,
    pub dirty: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChapterDetailDto {
    pub id: String,
    pub index: usize,
    pub title: String,
    pub html: String,
    pub word_count: usize,
}

#[derive(Debug, Clone, Serialize)]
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

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorkspaceStateDto {
    pub has_project: bool,
    pub metadata: Option<ProjectMetadataDto>,
    pub chapters: Vec<ChapterSummaryDto>,
    pub active_chapter_index: usize,
    pub active_chapter: Option<ChapterDetailDto>,
    pub recent_projects: Vec<RecentProjectEntry>,
}

fn convert_full_work_to_project(work_id: i32, full: Ao3FullWork) -> Ao3Project {
    let mut proj = Ao3Project::new();
    proj.title = if full.summary.title.trim().is_empty() {
        format!("AO3 Work {}", work_id)
    } else {
        full.summary.title.trim().to_string()
    };
    proj.author = if full.summary.pseud.trim().is_empty() {
        "Anonymous".to_string()
    } else {
        full.summary.pseud.trim().to_string()
    };
    if !full.summary.rating.trim().is_empty() {
        proj.rating = full.summary.rating.trim().to_string();
    }
    proj.archive_warnings = full.summary.archive_warnings;
    proj.categories = full.summary.categories;
    proj.fandoms = if full.summary.fandoms.is_empty() && !full.summary.fandom.trim().is_empty() {
        vec![full.summary.fandom.trim().to_string()]
    } else {
        full.summary.fandoms
    };
    proj.relationships = full.summary.relationships;
    proj.characters = full.summary.characters;
    proj.tags = full.summary.tags;

    if !full.work_skin_css.trim().is_empty() {
        proj.work_skin_css = full.work_skin_css;
    }

    if !full.chapters.is_empty() {
        proj.chapters = full
            .chapters
            .into_iter()
            .enumerate()
            .map(|(idx, ch)| {
                let title = if ch.title.trim().is_empty() {
                    format!("Chapter {}", idx + 1)
                } else {
                    ch.title.trim().to_string()
                };
                let body = if ch.body_html.trim().is_empty() {
                    "<p></p>".to_string()
                } else {
                    ch.body_html
                };
                let mut chapter = Chapter::with_id(Uuid::new_v4(), title, idx as i32, body);
                chapter.dirty_chapter = true;
                chapter
            })
            .collect();
    }

    proj.active_chapter_index = 0;
    proj.mark_dirty_by("ao3-import");
    let commit_author = proj.author.clone();
    proj.append_history_commit(&commit_author, &format!("Imported AO3 work #{}", work_id));
    proj
}

fn build_workspace_state(state: &AppState) -> WorkspaceStateDto {
    let ws_arc = state.handler.workspace();
    let ws = ws_arc.lock();
    let recent_projects = AppState::load_recent_projects();

    let Some(proj) = ws.project.as_ref() else {
        return WorkspaceStateDto {
            has_project: false,
            metadata: None,
            chapters: Vec::new(),
            active_chapter_index: 0,
            active_chapter: None,
            recent_projects,
        };
    };

    let chapters: Vec<ChapterSummaryDto> = proj
        .chapters
        .iter()
        .map(|ch| ChapterSummaryDto {
            id: ch.id_string(),
            title: ch.title.clone(),
            order: ch.order,
            word_count: ch.word_count(),
            unloaded: ch.unloaded,
            dirty: ch.dirty_chapter,
        })
        .collect();

    let total_words = chapters.iter().map(|c| c.word_count).sum();
    let active_idx = ws
        .active_chapter_index
        .min(proj.chapters.len().saturating_sub(1));

    let active_chapter = proj.chapters.get(active_idx).map(|ch| ChapterDetailDto {
        id: ch.id_string(),
        index: active_idx,
        title: ch.title.clone(),
        html: ch.html_for_save(),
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

#[tauri::command]
pub async fn ao3_get_auth_status(state: State<'_, AppState>) -> AppResult<Ao3AuthStatusDto> {
    let session = state.ao3_session.lock().clone();
    let authenticated = session.is_authenticated();
    let username = session.username().to_string();
    let pseuds = if authenticated && !username.is_empty() {
        vec![username.clone()]
    } else {
        Vec::new()
    };

    Ok(Ao3AuthStatusDto {
        authenticated,
        username,
        pseuds,
    })
}

#[tauri::command]
pub async fn ao3_login_with_cookie(
    username: String,
    cookie_header: String,
    state: State<'_, AppState>,
) -> AppResult<Ao3AuthStatusDto> {
    let mut session = state.ao3_session.lock().clone();

    let (updated_session, verified_user, pseuds) =
        tokio::task::spawn_blocking(move || -> AppResult<_> {
            let user = session
                .verify_and_set_cookie(&cookie_header, &username)
                .map_err(AppError::Network)?;

            let pseud_names: Vec<String> = match Ao3Client::fetch_pseuds(&mut session) {
                Ok(list) if !list.is_empty() => list.into_iter().map(|p| p.name).collect(),
                _ => vec![user.clone()],
            };

            Ok((session, user, pseud_names))
        })
        .await
        .map_err(|e| AppError::Network(format!("AO3 login worker failed: {}", e)))??;

    *state.ao3_session.lock() = updated_session;

    Ok(Ao3AuthStatusDto {
        authenticated: true,
        username: verified_user,
        pseuds,
    })
}

#[tauri::command]
pub async fn ao3_logout(state: State<'_, AppState>) -> AppResult<Ao3AuthStatusDto> {
    state.ao3_session.lock().logout();
    Ok(Ao3AuthStatusDto {
        authenticated: false,
        username: String::new(),
        pseuds: Vec::new(),
    })
}

#[tauri::command]
pub async fn ao3_fetch_works(
    pseud: String,
    include_drafts: bool,
    state: State<'_, AppState>,
) -> AppResult<Vec<Ao3WorkSummaryDto>> {
    let mut session = state.ao3_session.lock().clone();
    if !session.is_authenticated() {
        return Err(AppError::Network(
            "Sign in to AO3 with your session cookie first.".to_string(),
        ));
    }

    let expected_user = session.username().to_string();
    let (updated_session, works) = tokio::task::spawn_blocking(move || -> AppResult<_> {
        let items = Ao3Client::fetch_works_list(&mut session, &pseud, include_drafts)
            .map_err(AppError::Network)?;
        Ok((session, items))
    })
    .await
    .map_err(|e| AppError::Network(format!("AO3 works fetch failed: {}", e)))??;

    {
        let mut guard = state.ao3_session.lock();
        if guard.is_authenticated() && guard.username() == expected_user {
            *guard = updated_session;
        }
    }

    let mapped = works
        .into_iter()
        .map(|w| {
            let fandoms = if w.fandoms.is_empty() && !w.fandom.trim().is_empty() {
                vec![w.fandom]
            } else {
                w.fandoms
            };
            let chapters = if w.total_chapters > 0 {
                format!("{}/{}", w.chapter_count, w.total_chapters)
            } else {
                format!("{}/?", w.chapter_count)
            };

            Ao3WorkSummaryDto {
                work_id: w.work_id,
                title: w.title,
                author: w.pseud,
                fandoms,
                words: w.word_count,
                chapters,
                is_draft: w.is_draft,
            }
        })
        .collect();

    Ok(mapped)
}

#[tauri::command]
pub async fn ao3_fetch_work_skins(state: State<'_, AppState>) -> AppResult<Vec<Ao3WorkSkinDto>> {
    let mut session = state.ao3_session.lock().clone();
    if !session.is_authenticated() {
        return Err(AppError::Network(
            "Sign in to AO3 with your session cookie first.".to_string(),
        ));
    }

    let expected_user = session.username().to_string();
    let (updated_session, skins) = tokio::task::spawn_blocking(move || -> AppResult<_> {
        let items = Ao3Client::fetch_work_skins(&mut session).map_err(AppError::Network)?;
        Ok((session, items))
    })
    .await
    .map_err(|e| AppError::Network(format!("AO3 skins fetch failed: {}", e)))??;

    {
        let mut guard = state.ao3_session.lock();
        if guard.is_authenticated() && guard.username() == expected_user {
            *guard = updated_session;
        }
    }

    let mapped = skins
        .into_iter()
        .map(|s| Ao3WorkSkinDto {
            skin_id: s.skin_id,
            title: s.name,
            css_preview: s.css_content,
        })
        .collect();

    Ok(mapped)
}

#[tauri::command]
pub async fn ao3_import_work(
    work_id: i32,
    app: AppHandle,
    state: State<'_, AppState>,
) -> AppResult<WorkspaceStateDto> {
    if work_id <= 0 {
        return Err(AppError::Validation(
            "Work ID must be a positive number".to_string(),
        ));
    }

    let mut session = state.ao3_session.lock().clone();
    if !session.is_authenticated() {
        return Err(AppError::Network(
            "Sign in to AO3 with your session cookie first.".to_string(),
        ));
    }

    let expected_user = session.username().to_string();
    let (updated_session, full_work) = tokio::task::spawn_blocking(move || -> AppResult<_> {
        let work = Ao3Client::fetch_full_work(&mut session, work_id).map_err(AppError::Network)?;
        Ok((session, work))
    })
    .await
    .map_err(|e| AppError::Network(format!("AO3 import failed: {}", e)))??;

    {
        let mut guard = state.ao3_session.lock();
        if guard.is_authenticated() && guard.username() == expected_user {
            *guard = updated_session;
        }
    }

    let proj = convert_full_work_to_project(work_id, full_work);
    state.handler.set_project(Some(proj));
    let _ = app.emit("workspace-updated", ());

    Ok(build_workspace_state(&state))
}
