use crate::error::{AppError, AppResult};
use crate::state::{AppState, PluginWidgetDescriptor, PluginWindowDescriptor};
use ensemble_core::AppPaths;
use ensemble_plugin_engine::{
    ChapterSummary, PluginActionType, PluginHostContext, PluginManager, PluginMetadata,
    PluginPendingAction,
};
use serde::Serialize;
use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use tauri::ipc::Channel;
use tauri::{AppHandle, Emitter, State};

const DEFAULT_MARKETPLACE_REPO_URL: &str = "https://plugins.ensemble-ao3.org";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginPermissionScopeDto {
    pub label: String,
    pub kind: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginToolbarActionDto {
    pub label: String,
    pub func_name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginInfoDto {
    pub id: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    pub file_path: String,
    pub enabled: bool,
    pub quarantined: bool,
    pub quarantine_reason: String,
    pub last_error: String,
    pub peak_memory_bytes: usize,
    pub last_exec_ms: u64,
    pub allowed_domains: Vec<String>,
    pub scopes: Vec<PluginPermissionScopeDto>,
    pub toolbar_actions: Vec<PluginToolbarActionDto>,
    pub context_menu_actions: Vec<PluginToolbarActionDto>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SamplePluginCatalogItemDto {
    pub id: String,
    pub filename: String,
    pub name: String,
    pub version: String,
    pub author: String,
    pub description: String,
    pub category: String,
    pub scopes: Vec<PluginPermissionScopeDto>,
    pub installed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginQuarantineDto {
    pub plugin_id: String,
    pub plugin_name: String,
    pub reason: String,
    pub target_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PluginExecutionResultDto {
    pub workspace_modified: bool,
    pub status_message: Option<String>,
    pub toast_message: Option<String>,
    pub logs: Vec<String>,
    pub open_window: Option<PluginWindowDescriptor>,
    pub quarantines: Vec<PluginQuarantineDto>,
    pub errors: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "event", content = "data", rename_all = "camelCase")]
pub enum PluginInstallProgressEvent {
    #[serde(rename_all = "camelCase")]
    Started { plugin_id: String, name: String },
    #[serde(rename_all = "camelCase")]
    Progress {
        plugin_id: String,
        percent: u8,
        stage: String,
    },
    #[serde(rename_all = "camelCase")]
    Completed {
        plugin_id: String,
        success: bool,
        message: String,
    },
}

struct BuiltinSamplePlugin {
    id: &'static str,
    filename: &'static str,
    name: &'static str,
    version: &'static str,
    author: &'static str,
    category: &'static str,
    description: &'static str,
    scopes: &'static [(&'static str, &'static str)],
    source: &'static str,
}

const BUILTIN_SAMPLE_PLUGINS: &[BuiltinSamplePlugin] = &[
    BuiltinSamplePlugin {
        id: "ao3_dialogue_builder",
        filename: "ao3_dialogue_builder.er",
        name: "AO3 Chat Bubble & SMS Dialogue Builder",
        version: "1.2.0",
        author: "Ensemble Studio",
        category: "Work Skins",
        description: "Compose SMS and chat message bubbles via Ensemble's ui.* widgets and append scoped #workskin CSS.",
        scopes: &[
            ("Work Skin CSS", "chapter"),
            ("Sandbox UI", "ui"),
            ("No Network", "sandbox"),
        ],
        source: concat!(
            "# @name: AO3 Chat Bubble & SMS Dialogue Builder\n",
            "# @version: 1.2.0\n",
            "# @author: Ensemble Studio\n",
            "# @description: Interactive custom UI window to insert AO3 chat bubbles and Work Skin CSS.\n",
            "\n",
            "@on_toolbar_click(\"Open Chat Bubble Builder UI\")\n",
            "@on_context_menu(\"Chat Bubble from Selection\")\n",
            "def open_chat_builder():\n",
            "    sel = editor.get_selection()\n",
            "    ui.create_window(\"AO3 Chat Bubble & SMS Builder\", 480, 420)\n",
            "    ui.add_label(\"lbl_head\", \"Compose an SMS or chat message bubble using Ensemble's exposed UI widgets:\")\n",
            "    ui.add_input(\"inp_sender\", \"Character Name (e.g. Character A)\", \"Character A\")\n",
            "    ui.add_input(\"inp_align\", \"Bubble Style: left or right\", \"left\")\n",
            "    ui.add_text_area(\"txt_msg\", sel)\n",
            "    ui.add_button(\"btn_add_bubble\", \"Insert Chat Bubble into Chapter\", \"on_insert_bubble\")\n",
            "    ui.add_button(\"btn_inject_css\", \"Add Chat Bubble CSS to Work Skin\", \"on_inject_css\")\n",
            "    ui.show_window()\n",
            "\n",
            "def on_insert_bubble(widget_id):\n",
            "    sender = ui.get_text(\"inp_sender\")\n",
            "    side = ui.get_text(\"inp_align\")\n",
            "    msg = ui.get_text(\"txt_msg\")\n",
            "    cls = \"chat-bubble-left\"\n",
            "    if side == \"right\":\n",
            "        cls = \"chat-bubble-right\"\n",
            "    html = '<div class=\"chat-row\"><p class=\"chat-sender\"><b>' + sender + '</b></p><p class=\"' + cls + '\">' + msg + '</p></div>'\n",
            "    editor.insert_html(html)\n",
            "    status.notify(\"Inserted chat bubble for \" + sender)\n",
            "\n",
            "def on_inject_css(widget_id):\n",
            "    css = editor.get_work_skin_css()\n",
            "    snippet = \"\\n#workskin .chat-row { margin: 10px 0; }\\n#workskin .chat-sender { font-size: 0.85em; opacity: 0.75; margin-bottom: 2px; }\\n#workskin .chat-bubble-left { display: inline-block; background: #e5e5ea; color: #111; padding: 8px 14px; border-radius: 16px 16px 16px 4px; max-width: 78%; }\\n#workskin .chat-bubble-right { display: inline-block; background: #3584e4; color: #fff; padding: 8px 14px; border-radius: 16px 16px 4px 16px; max-width: 78%; }\\n\"\n",
            "    editor.set_work_skin_css(css + snippet)\n",
            "    status.notify(\"Injected AO3 Chat Bubble rules into Work Skin CSS!\")\n",
        ),
    },
    BuiltinSamplePlugin {
        id: "reading_time_helper",
        filename: "reading_time_helper.er",
        name: "Reading Time & Dialogue Counter",
        version: "1.1.0",
        author: "Ensemble Studio",
        category: "Formatting",
        description: "Calculates estimated reading time in the status bar and opens a Chapter Statistics window.",
        scopes: &[
            ("Active Chapter", "chapter"),
            ("Sandbox UI", "ui"),
            ("No Network", "sandbox"),
        ],
        source: concat!(
            "# @name: Reading Time & Dialogue Counter\n",
            "# @version: 1.1.0\n",
            "# @author: Ensemble Studio\n",
            "# @description: Calculates estimated reading time and opens a custom plugin stats window.\n",
            "\n",
            "@on_chapter_change\n",
            "def update_reading_badge(chapter_idx):\n",
            "    words = editor.get_word_count()\n",
            "    mins = int(words / 200)\n",
            "    if mins < 1 and words > 0:\n",
            "        mins = 1\n",
            "    status.set_badge(\"~\" + str(mins) + \" min read\")\n",
            "    storage.set(\"last_word_count\", str(words))\n",
            "\n",
            "@on_toolbar_click(\"Chapter Stats Window\")\n",
            "@on_context_menu(\"Chapter Reading Stats\")\n",
            "def show_stats_popup():\n",
            "    text = editor.get_plain_text()\n",
            "    words = editor.get_word_count()\n",
            "    title = editor.get_chapter_title()\n",
            "    mins = int(words / 200)\n",
            "    if mins < 1 and words > 0:\n",
            "        mins = 1\n",
            "    ui.create_window(\"Chapter Statistics: \" + title, 420, 300)\n",
            "    ui.add_label(\"lbl_title\", \"Chapter: \" + title)\n",
            "    ui.add_label(\"lbl_words\", \"Word Count: \" + str(words) + \" words\")\n",
            "    ui.add_label(\"lbl_chars\", \"Character Count: \" + str(len(text)) + \" characters\")\n",
            "    ui.add_label(\"lbl_time\", \"Estimated Reading Time: ~\" + str(mins) + \" min (at 200 WPM)\")\n",
            "    ui.show_window()\n",
        ),
    },
    BuiltinSamplePlugin {
        id: "scene_divider_tool",
        filename: "scene_divider_tool.er",
        name: "Aesthetic AO3 Scene Break Inserter",
        version: "1.0.0",
        author: "Ensemble Studio",
        category: "Formatting",
        description: "Custom UI picker for inserting centered ornamental AO3 scene dividers and horizontal rules.",
        scopes: &[
            ("Active Chapter", "chapter"),
            ("Sandbox UI", "ui"),
            ("No Network", "sandbox"),
        ],
        source: concat!(
            "# @name: Aesthetic AO3 Scene Break Inserter\n",
            "# @version: 1.0.0\n",
            "# @author: Ensemble Studio\n",
            "# @description: Custom UI tool to insert ornamental AO3 scene breaks into the active chapter.\n",
            "\n",
            "@on_toolbar_click(\"Scene Break Inserter UI\")\n",
            "@on_context_menu(\"Insert Scene Break\")\n",
            "def open_divider_ui():\n",
            "    ui.create_window(\"AO3 Scene Break Inserter\", 420, 320)\n",
            "    ui.add_label(\"lbl_prompt\", \"Customize or insert an ornamental scene divider:\")\n",
            "    ui.add_input(\"inp_symbol\", \"Ornament symbols\", \"* * *\")\n",
            "    ui.add_button(\"btn_ornament\", \"Insert Ornamental Scene Break\", \"on_insert_ornament\")\n",
            "    ui.add_button(\"btn_hr\", \"Insert Standard <hr> Rule\", \"on_insert_hr\")\n",
            "    ui.show_window()\n",
            "\n",
            "def on_insert_ornament(widget_id):\n",
            "    sym = ui.get_text(\"inp_symbol\")\n",
            "    editor.insert_html('<p align=\"center\">' + sym + '</p>')\n",
            "    status.notify(\"Inserted ornamental scene break: \" + sym)\n",
            "\n",
            "def on_insert_hr(widget_id):\n",
            "    editor.insert_html(\"<hr />\")\n",
            "    status.notify(\"Inserted <hr /> scene break\")\n",
        ),
    },
    BuiltinSamplePlugin {
        id: "word_sprint_tracker",
        filename: "word_sprint_tracker.er",
        name: "Word Sprint & Goal Tracker",
        version: "1.0.0",
        author: "Ensemble Studio",
        category: "Lore & Notes",
        description: "Uses isolated storage.* persistence and a live word-count goal tracker window.",
        scopes: &[
            ("Active Chapter", "chapter"),
            ("Sandbox UI", "ui"),
            ("No Network", "sandbox"),
        ],
        source: concat!(
            "# @name: Word Sprint & Goal Tracker\n",
            "# @version: 1.0.0\n",
            "# @author: Ensemble Studio\n",
            "# @description: Set chapter word goals stored in isolated storage with live progress UI.\n",
            "\n",
            "@on_toolbar_click(\"Word Goal Tracker UI\")\n",
            "@on_context_menu(\"Word Goal Tracker\")\n",
            "def open_goal_ui():\n",
            "    saved_goal = storage.get(\"target_words\", \"2500\")\n",
            "    current = editor.get_word_count()\n",
            "    ui.create_window(\"Word Sprint & Goal Tracker\", 420, 310)\n",
            "    ui.add_label(\"lbl_curr\", \"Current Chapter Words: \" + str(current))\n",
            "    ui.add_input(\"inp_goal\", \"Target word count\", saved_goal)\n",
            "    ui.add_button(\"btn_save_goal\", \"Save & Update Goal Badge\", \"on_save_goal\")\n",
            "    ui.show_window()\n",
            "\n",
            "def on_save_goal(widget_id):\n",
            "    goal_str = ui.get_text(\"inp_goal\")\n",
            "    storage.set(\"target_words\", goal_str)\n",
            "    curr = editor.get_word_count()\n",
            "    status.set_badge(str(curr) + \" / \" + goal_str + \" words\")\n",
            "    status.notify(\"Updated chapter word goal to \" + goal_str + \" words!\")\n",
        ),
    },
    BuiltinSamplePlugin {
        id: "ao3_https_link_inspector",
        filename: "ao3_https_link_inspector.er",
        name: "HTTPS Endpoint & Homograph Link Inspector",
        version: "1.0.0",
        author: "Ensemble Studio",
        category: "AO3 Export",
        description: "Inspects URLs via http.inspect_link() for homograph risks and runs mediated zero-redirect HTTPS requests.",
        scopes: &[
            ("HTTPS: archiveofourown.org", "network"),
            ("Sandbox UI", "ui"),
        ],
        source: concat!(
            "# @name: HTTPS Endpoint & Homograph Link Inspector\n",
            "# @version: 1.0.0\n",
            "# @author: Ensemble Studio\n",
            "# @description: Inspect URLs for Cyrillic/homograph Character IDs and test mediated HTTPS requests.\n",
            "\n",
            "@on_toolbar_click(\"HTTPS & Link Security UI\")\n",
            "@on_context_menu(\"Inspect Link Security\")\n",
            "def open_net_inspector():\n",
            "    ui.create_window(\"HTTPS & Character-ID Link Inspector\", 500, 420)\n",
            "    ui.add_label(\"lbl_info\", \"Enter an HTTPS URL to inspect its Unicode Character IDs or perform a mediated zero-redirect HTTPS request:\")\n",
            "    ui.add_input(\"inp_url\", \"https://archiveofourown.org\", \"https://archiveofourown.org\")\n",
            "    ui.add_button(\"btn_check_chars\", \"Inspect Link Character IDs\", \"on_inspect_link\")\n",
            "    ui.add_button(\"btn_fetch_https\", \"Perform Mediated HTTPS GET\", \"on_fetch_https\")\n",
            "    ui.add_text_area(\"txt_result\", \"Ready. Click 'Inspect Link Character IDs' or enable HTTPS Network Access + domain whitelist to test 'Perform Mediated HTTPS GET'.\")\n",
            "    ui.show_window()\n",
            "\n",
            "def on_inspect_link(widget_id):\n",
            "    target = ui.get_text(\"inp_url\")\n",
            "    info = http.inspect_link(target)\n",
            "    if info[\"homograph_detected\"]:\n",
            "        ui.set_text(\"txt_result\", \"SECURITY WARNING (Homograph Spoofing Attempt):\\n\" + info[\"warning\"] + \"\\n\\nCharacter-ID View: \" + info[\"character_id_link\"])\n",
            "    else:\n",
            "        ui.set_text(\"txt_result\", \"Link Safe: \" + str(info[\"safe\"]) + \"\\nHTTPS: \" + str(info[\"https\"]) + \"\\nHost: \" + info[\"host\"] + \"\\nHost Character IDs: \" + info[\"host_character_ids\"])\n",
            "\n",
            "def on_fetch_https(widget_id):\n",
            "    target = ui.get_text(\"inp_url\")\n",
            "    resp = http.get(target)\n",
            "    ui.set_text(\"txt_result\", \"HTTP Status: \" + str(resp[\"status\"]) + \" (OK: \" + str(resp[\"ok\"]) + \")\\nError: \" + resp[\"error\"] + \"\\nBytes received: \" + str(len(resp[\"body\"])))\n",
        ),
    },
];

fn marketplace_repo_config_path() -> PathBuf {
    AppPaths::app_config_dir().join("marketplace_repo_url.txt")
}

fn build_scopes_for_metadata(meta: &PluginMetadata) -> Vec<PluginPermissionScopeDto> {
    let mut scopes = Vec::new();
    if meta.permissions.allow_editor_read
        || meta.permissions.allow_editor_write
        || meta.scan_report.uses_editor_read
        || meta.scan_report.uses_editor_write
    {
        scopes.push(PluginPermissionScopeDto {
            label: "Active Chapter".to_string(),
            kind: "chapter".to_string(),
        });
    }
    if meta.permissions.allow_ui || meta.scan_report.uses_ui {
        scopes.push(PluginPermissionScopeDto {
            label: "Sandbox UI".to_string(),
            kind: "ui".to_string(),
        });
    }
    if meta.permissions.allow_network || meta.scan_report.uses_network {
        if meta.scan_report.detected_domains.is_empty() {
            scopes.push(PluginPermissionScopeDto {
                label: "HTTPS Network".to_string(),
                kind: "network".to_string(),
            });
        } else {
            for domain in &meta.scan_report.detected_domains {
                scopes.push(PluginPermissionScopeDto {
                    label: format!("HTTPS: {}", domain),
                    kind: "network".to_string(),
                });
            }
        }
    } else {
        scopes.push(PluginPermissionScopeDto {
            label: "No Network".to_string(),
            kind: "sandbox".to_string(),
        });
    }
    scopes
}

fn collect_installed_plugins(pm: &PluginManager) -> Vec<PluginInfoDto> {
    let actions = pm.toolbar_actions();
    let ctx_actions = pm.context_menu_actions();
    pm.plugins()
        .into_iter()
        .map(|meta| {
            let allowed_domains = meta
                .permissions
                .allowed_domains
                .iter()
                .filter(|(_, &allowed)| allowed)
                .map(|(domain, _)| domain.clone())
                .collect();
            let scopes = build_scopes_for_metadata(&meta);
            let toolbar_actions = actions
                .iter()
                .filter(|a| a.plugin_id == meta.id)
                .map(|a| PluginToolbarActionDto {
                    label: a.label.clone(),
                    func_name: a.func_name.clone(),
                })
                .collect();
            let context_menu_actions = ctx_actions
                .iter()
                .filter(|a| a.plugin_id == meta.id)
                .map(|a| PluginToolbarActionDto {
                    label: a.label.clone(),
                    func_name: a.func_name.clone(),
                })
                .collect();

            PluginInfoDto {
                id: meta.id,
                name: meta.name,
                version: meta.version,
                author: meta.author,
                description: meta.description,
                file_path: meta.file_path,
                enabled: meta.enabled,
                quarantined: meta.quarantined,
                quarantine_reason: meta.quarantine_reason,
                last_error: meta.last_error,
                peak_memory_bytes: meta.peak_memory_bytes,
                last_exec_ms: meta.last_exec_ms,
                allowed_domains,
                scopes,
                toolbar_actions,
                context_menu_actions,
            }
        })
        .collect()
}

fn build_host_context(
    state: &AppState,
    widget_values: BTreeMap<String, String>,
    selected_text: String,
) -> PluginHostContext {
    let ws_arc = state.handler.workspace();
    let ws = ws_arc.lock();
    let active_idx = ws.active_chapter_index;
    let Some(proj) = ws.project.as_ref() else {
        return PluginHostContext {
            selected_text,
            ui_widget_values: widget_values,
            ..Default::default()
        };
    };

    let chapters: Vec<ChapterSummary> = proj
        .chapters
        .iter()
        .map(|ch| ChapterSummary {
            title: ch.title.clone(),
            html: ch.html_for_save(),
            word_count: ch.word_count(),
        })
        .collect();

    let (title, html, plain_text, word_count) = proj
        .chapters
        .get(active_idx)
        .map(|ch| {
            (
                ch.title.clone(),
                ch.html_for_save(),
                ch.to_plain_text(),
                ch.word_count(),
            )
        })
        .unwrap_or_default();

    PluginHostContext {
        current_chapter_index: active_idx as i32,
        current_chapter_title: title,
        current_chapter_html: html,
        current_plain_text: plain_text,
        selected_text,
        work_skin_css: proj.work_skin_css.clone(),
        word_count,
        chapters,
        ui_widget_values: widget_values,
    }
}

fn apply_pending_actions(
    app: &AppHandle,
    state: &AppState,
    actions: Vec<PluginPendingAction>,
    emitted_errors: Vec<(String, String)>,
    emitted_quarantines: Vec<ensemble_plugin_engine::SecurityQuarantineEvent>,
    initial_log: Option<String>,
) -> PluginExecutionResultDto {
    let mut workspace_modified = false;
    let mut status_message: Option<String> = None;
    let mut toast_message: Option<String> = None;
    let mut logs: Vec<String> = Vec::new();
    if let Some(entry) = initial_log {
        logs.push(entry);
    }
    let mut open_window: Option<PluginWindowDescriptor> = None;

    for act in actions {
        let pid = act.source_plugin_id.clone();
        match act.action_type {
            PluginActionType::SetChapterHtml => {
                let updated = state.handler.with_project_mut(|proj| {
                    let idx = proj.active_chapter_index;
                    if let Some(ch) = proj.chapters.get_mut(idx) {
                        ch.set_html_modified(act.payload);
                        proj.mark_dirty_by(&format!("plugin:{}", pid));
                        true
                    } else {
                        false
                    }
                });
                if updated == Some(true) {
                    workspace_modified = true;
                }
            }
            PluginActionType::InsertHtmlAtCursor | PluginActionType::ReplaceSelection => {
                let updated = state.handler.with_project_mut(|proj| {
                    let idx = proj.active_chapter_index;
                    if let Some(ch) = proj.chapters.get_mut(idx) {
                        let mut current = ch.html_for_save();
                        current.push_str(&act.payload);
                        ch.set_html_modified(current);
                        proj.mark_dirty_by(&format!("plugin:{}", pid));
                        true
                    } else {
                        false
                    }
                });
                if updated == Some(true) {
                    workspace_modified = true;
                }
            }
            PluginActionType::SetWorkSkinCss => {
                let updated = state.handler.with_project_mut(|proj| {
                    proj.work_skin_css = act.payload;
                    proj.mark_dirty_by(&format!("plugin:{}", pid));
                    true
                });
                if updated == Some(true) {
                    workspace_modified = true;
                }
            }
            PluginActionType::SetChapterTitle => {
                let updated = state.handler.with_project_mut(|proj| {
                    let idx = proj.active_chapter_index;
                    if let Some(ch) = proj.chapters.get_mut(idx) {
                        ch.title = act.payload;
                        ch.dirty_chapter = true;
                        proj.mark_dirty_by(&format!("plugin:{}", pid));
                        true
                    } else {
                        false
                    }
                });
                if updated == Some(true) {
                    workspace_modified = true;
                }
            }
            PluginActionType::ShowStatusBadge => {
                status_message = Some(act.payload);
            }
            PluginActionType::ClearStatusBadge => {
                status_message = Some(String::new());
            }
            PluginActionType::ShowToastNotification => {
                toast_message = Some(act.payload);
            }
            PluginActionType::UiCreateWindow => {
                let mut wins = state.plugin_windows.lock();
                wins.insert(
                    pid.clone(),
                    PluginWindowDescriptor {
                        plugin_id: pid,
                        title: act.payload,
                        visible: false,
                        widgets: Vec::new(),
                    },
                );
            }
            PluginActionType::UiAddLabel => {
                let mut wins = state.plugin_windows.lock();
                if let Some(win) = wins.get_mut(&pid) {
                    win.widgets.push(PluginWidgetDescriptor {
                        id: act.payload,
                        kind: "label".to_string(),
                        text: act.secondary_payload,
                        value: String::new(),
                        callback: None,
                    });
                }
            }
            PluginActionType::UiAddInput => {
                let mut wins = state.plugin_windows.lock();
                if let Some(win) = wins.get_mut(&pid) {
                    win.widgets.push(PluginWidgetDescriptor {
                        id: act.payload,
                        kind: "input".to_string(),
                        text: act.secondary_payload,
                        value: act.tertiary_payload,
                        callback: None,
                    });
                }
            }
            PluginActionType::UiAddTextArea => {
                let mut wins = state.plugin_windows.lock();
                if let Some(win) = wins.get_mut(&pid) {
                    win.widgets.push(PluginWidgetDescriptor {
                        id: act.payload,
                        kind: "textarea".to_string(),
                        text: String::new(),
                        value: act.secondary_payload,
                        callback: None,
                    });
                }
            }
            PluginActionType::UiAddButton => {
                let mut wins = state.plugin_windows.lock();
                if let Some(win) = wins.get_mut(&pid) {
                    win.widgets.push(PluginWidgetDescriptor {
                        id: act.payload,
                        kind: "button".to_string(),
                        text: act.secondary_payload,
                        value: String::new(),
                        callback: if act.tertiary_payload.is_empty() {
                            None
                        } else {
                            Some(act.tertiary_payload)
                        },
                    });
                }
            }
            PluginActionType::UiSetWidgetText => {
                let mut wins = state.plugin_windows.lock();
                if let Some(win) = wins.get_mut(&pid) {
                    if let Some(w) = win.widgets.iter_mut().find(|w| w.id == act.payload) {
                        if w.kind == "label" || w.kind == "button" {
                            w.text = act.secondary_payload;
                        } else {
                            w.value = act.secondary_payload;
                        }
                    }
                    if win.visible {
                        open_window = Some(win.clone());
                    }
                }
            }
            PluginActionType::UiShowWindow => {
                let mut wins = state.plugin_windows.lock();
                if let Some(win) = wins.get_mut(&pid) {
                    win.visible = true;
                    open_window = Some(win.clone());
                }
            }
            PluginActionType::UiCloseWindow => {
                let mut wins = state.plugin_windows.lock();
                if let Some(win) = wins.get_mut(&pid) {
                    win.visible = false;
                }
                open_window = None;
            }
            PluginActionType::UiClearWindow => {
                let mut wins = state.plugin_windows.lock();
                if let Some(win) = wins.get_mut(&pid) {
                    win.widgets.clear();
                    if win.visible {
                        open_window = Some(win.clone());
                    }
                }
            }
            PluginActionType::UiShowMessageBox => {
                let msg = if act.payload.is_empty() {
                    act.secondary_payload
                } else if act.secondary_payload.is_empty() || act.payload == act.secondary_payload {
                    act.payload
                } else {
                    format!("{}: {}", act.payload, act.secondary_payload)
                };
                logs.push(msg.clone());
                if toast_message.is_none() {
                    toast_message = Some(msg);
                }
            }
            PluginActionType::SendPluginMessage => {}
        }
    }

    if workspace_modified {
        let _ = app.emit("workspace-updated", ());
    }

    let errors = emitted_errors
        .into_iter()
        .map(|(pid, err)| format!("{}: {}", pid, err))
        .collect();

    let quarantines = emitted_quarantines
        .into_iter()
        .map(|q| PluginQuarantineDto {
            plugin_id: q.plugin_id,
            plugin_name: q.plugin_name,
            reason: q.reason,
            target_url: q.target_url,
        })
        .collect();

    PluginExecutionResultDto {
        workspace_modified,
        status_message,
        toast_message,
        logs,
        open_window,
        quarantines,
        errors,
    }
}

#[tauri::command]
pub fn list_installed_plugins(state: State<'_, AppState>) -> AppResult<Vec<PluginInfoDto>> {
    let pm = state.plugin_manager.lock();
    Ok(collect_installed_plugins(&pm))
}

#[tauri::command]
pub fn list_sample_plugin_catalog(
    state: State<'_, AppState>,
) -> AppResult<Vec<SamplePluginCatalogItemDto>> {
    let pm = state.plugin_manager.lock();
    let installed_ids: Vec<String> = pm.plugins().into_iter().map(|p| p.id).collect();
    drop(pm);

    let catalog = BUILTIN_SAMPLE_PLUGINS
        .iter()
        .map(|item| SamplePluginCatalogItemDto {
            id: item.id.to_string(),
            filename: item.filename.to_string(),
            name: item.name.to_string(),
            version: item.version.to_string(),
            author: item.author.to_string(),
            description: item.description.to_string(),
            category: item.category.to_string(),
            scopes: item
                .scopes
                .iter()
                .map(|(label, kind)| PluginPermissionScopeDto {
                    label: (*label).to_string(),
                    kind: (*kind).to_string(),
                })
                .collect(),
            installed: installed_ids.iter().any(|id| id == item.id),
        })
        .collect();

    Ok(catalog)
}

#[tauri::command]
pub fn install_sample_plugin(
    plugin_id: String,
    on_progress: Channel<PluginInstallProgressEvent>,
    state: State<'_, AppState>,
) -> AppResult<Vec<PluginInfoDto>> {
    let sample = BUILTIN_SAMPLE_PLUGINS
        .iter()
        .find(|item| item.id == plugin_id)
        .ok_or_else(|| AppError::Plugin(format!("Sample plugin '{}' not found", plugin_id)))?;

    let _ = on_progress.send(PluginInstallProgressEvent::Started {
        plugin_id: sample.id.to_string(),
        name: sample.name.to_string(),
    });

    let _ = on_progress.send(PluginInstallProgressEvent::Progress {
        plugin_id: sample.id.to_string(),
        percent: 35,
        stage: "Writing .er script to plugins directory...".to_string(),
    });

    let dest_path = PluginManager::plugins_dir().join(sample.filename);
    fs::write(&dest_path, sample.source.as_bytes())?;

    let _ = on_progress.send(PluginInstallProgressEvent::Progress {
        plugin_id: sample.id.to_string(),
        percent: 75,
        stage: "Validating AST and sandbox permissions...".to_string(),
    });

    let mut pm = state.plugin_manager.lock();
    if let Err(err) = pm.load_plugin_from_file(&dest_path) {
        let _ = on_progress.send(PluginInstallProgressEvent::Completed {
            plugin_id: sample.id.to_string(),
            success: false,
            message: err.clone(),
        });
        return Err(AppError::Plugin(err));
    }

    let _ = on_progress.send(PluginInstallProgressEvent::Completed {
        plugin_id: sample.id.to_string(),
        success: true,
        message: format!("Installed {}", sample.name),
    });

    Ok(collect_installed_plugins(&pm))
}

#[tauri::command]
pub fn install_local_plugin(
    path: String,
    state: State<'_, AppState>,
) -> AppResult<Vec<PluginInfoDto>> {
    let trimmed = path.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation("Plugin path cannot be empty".to_string()));
    }
    let file_path = Path::new(trimmed);
    if !file_path.is_file() {
        return Err(AppError::Validation(format!(
            "Plugin file not found: {}",
            trimmed
        )));
    }

    let mut pm = state.plugin_manager.lock();
    pm.load_plugin_from_file(file_path)
        .map_err(AppError::Plugin)?;
    Ok(collect_installed_plugins(&pm))
}

#[tauri::command]
pub fn toggle_plugin_enabled(
    plugin_id: String,
    enabled: bool,
    state: State<'_, AppState>,
) -> AppResult<Vec<PluginInfoDto>> {
    let mut pm = state.plugin_manager.lock();
    pm.set_plugin_enabled(&plugin_id, enabled);
    Ok(collect_installed_plugins(&pm))
}

#[tauri::command]
pub fn uninstall_plugin(
    plugin_id: String,
    state: State<'_, AppState>,
) -> AppResult<Vec<PluginInfoDto>> {
    let mut pm = state.plugin_manager.lock();
    pm.uninstall_plugin(&plugin_id).map_err(AppError::Plugin)?;
    let list = collect_installed_plugins(&pm);
    drop(pm);

    state.plugin_windows.lock().remove(&plugin_id);
    Ok(list)
}

#[tauri::command]
pub fn run_plugin_action(
    plugin_id: String,
    func_name: String,
    selected_text: Option<String>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> AppResult<PluginExecutionResultDto> {
    let ctx = build_host_context(&state, BTreeMap::new(), selected_text.unwrap_or_default());

    let (actions, errors, quarantines) = {
        let mut pm = state.plugin_manager.lock();
        let plugin_meta = pm
            .plugins()
            .into_iter()
            .find(|p| p.id == plugin_id)
            .ok_or_else(|| AppError::Plugin(format!("Plugin '{}' is not installed", plugin_id)))?;
        if plugin_meta.quarantined {
            return Err(AppError::Plugin(format!(
                "Plugin '{}' is quarantined: {}",
                plugin_meta.name, plugin_meta.quarantine_reason
            )));
        }
        if !plugin_meta.enabled {
            return Err(AppError::Plugin(format!(
                "Plugin '{}' is disabled. Enable it before running actions.",
                plugin_meta.name
            )));
        }

        pm.trigger_plugin_action(&plugin_id, &func_name, &ctx);
        (
            pm.take_emitted_actions(),
            pm.take_emitted_errors(),
            pm.take_emitted_quarantines(),
        )
    };

    Ok(apply_pending_actions(
        &app,
        &state,
        actions,
        errors,
        quarantines,
        Some(format!("Executed {} on {}", func_name, plugin_id)),
    ))
}

#[tauri::command]
pub fn trigger_plugin_widget_callback(
    plugin_id: String,
    widget_id: String,
    callback: String,
    widget_values: BTreeMap<String, String>,
    app: AppHandle,
    state: State<'_, AppState>,
) -> AppResult<PluginExecutionResultDto> {
    {
        let mut wins = state.plugin_windows.lock();
        if let Some(win) = wins.get_mut(&plugin_id) {
            for w in &mut win.widgets {
                if let Some(val) = widget_values.get(&w.id) {
                    w.value = val.clone();
                }
            }
        }
    }

    let ctx = build_host_context(&state, widget_values, String::new());

    let (actions, errors, quarantines) = {
        let mut pm = state.plugin_manager.lock();
        pm.trigger_ui_widget_callback(&plugin_id, &callback, &widget_id, &ctx);
        (
            pm.take_emitted_actions(),
            pm.take_emitted_errors(),
            pm.take_emitted_quarantines(),
        )
    };

    let mut result = apply_pending_actions(
        &app,
        &state,
        actions,
        errors,
        quarantines,
        Some(format!("Triggered {} ({})", callback, widget_id)),
    );

    if result.open_window.is_none() {
        let wins = state.plugin_windows.lock();
        if let Some(win) = wins.get(&plugin_id) {
            if win.visible {
                result.open_window = Some(win.clone());
            }
        }
    }

    Ok(result)
}

#[tauri::command]
pub fn get_plugin_window(
    plugin_id: String,
    state: State<'_, AppState>,
) -> AppResult<Option<PluginWindowDescriptor>> {
    let wins = state.plugin_windows.lock();
    Ok(wins.get(&plugin_id).cloned())
}

#[tauri::command]
pub fn get_marketplace_repo_url() -> AppResult<String> {
    if let Ok(text) = fs::read_to_string(marketplace_repo_config_path()) {
        let trimmed = text.trim();
        if !trimmed.is_empty() {
            return Ok(trimmed.to_string());
        }
    }
    Ok(DEFAULT_MARKETPLACE_REPO_URL.to_string())
}

#[tauri::command]
pub fn set_marketplace_repo_url(url: String) -> AppResult<String> {
    let trimmed = url.trim();
    if trimmed.is_empty() {
        return Err(AppError::Validation(
            "Marketplace repository URL cannot be empty".to_string(),
        ));
    }
    let parsed = url::Url::parse(trimmed)
        .map_err(|_| AppError::Validation("Enter a valid repository URL".to_string()))?;
    if parsed.scheme() != "https" {
        return Err(AppError::Validation(
            "Marketplace repository URL must use https://".to_string(),
        ));
    }

    let dir = AppPaths::app_config_dir();
    fs::create_dir_all(&dir)?;
    fs::write(marketplace_repo_config_path(), trimmed.as_bytes())?;
    Ok(trimmed.to_string())
}
