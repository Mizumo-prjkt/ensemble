use ensemble_tauri_lib::commands::html::{generate_image_embed_html, lint_html};
use ensemble_tauri_lib::commands::system::get_help_topics;
use ensemble_tauri_lib::commands::theme::{get_theme_state, set_theme};
use ensemble_theme::ThemeManager;

#[test]
fn html_lint_maps_byte_offsets_to_one_based_line_and_col() {
    let html = "<p>Hello</p>\n<p style=\"color:red\">World</p>\n<script>alert(1)</script>";
    let res = lint_html(html.to_string()).expect("lint_html should succeed");
    assert_eq!(res.error_count, 2); // <script> open + close tags
    assert_eq!(res.warning_count, 1);

    let style_issue = res
        .issues
        .iter()
        .find(|i| i.severity == "warning")
        .expect("expected inline style warning");
    assert_eq!(style_issue.line, 2);
    assert_eq!(style_issue.col, 4);

    let script_issue = res
        .issues
        .iter()
        .find(|i| i.severity == "error")
        .expect("expected script error");
    assert_eq!(script_issue.line, 3);
    assert_eq!(script_issue.col, 1);
}

#[test]
fn image_embed_validates_scheme_and_escapes_alt_text() {
    let err = generate_image_embed_html(
        "javascript:alert(1)".to_string(),
        "bad".to_string(),
        None,
        None,
    );
    assert!(err.is_err());

    let ok = generate_image_embed_html(
        "https://example.org/cover.png".to_string(),
        "\"Harbor\" & Rain".to_string(),
        Some(640),
        None,
    )
    .expect("valid https URL should succeed");

    assert!(ok.contains("src=\"https://example.org/cover.png\""));
    assert!(ok.contains("alt=\"&quot;Harbor&quot; &amp; Rain\""));
    assert!(ok.contains("width=\"640\""));
}

#[test]
fn theme_tokens_map_reversi_and_paper_light_accurately() {
    let original = ThemeManager::instance().current_theme();

    let reversi = set_theme("reversi".to_string()).expect("reversi theme should apply");
    assert_eq!(reversi.tokens.theme_attribute, "reversi");
    assert_eq!(reversi.tokens.surface_base, "#141213");
    assert_eq!(reversi.tokens.accent_text, "#f07a7a");

    let light = set_theme("paper-light".to_string()).expect("paper-light theme should apply");
    assert_eq!(light.tokens.theme_attribute, "paper-light");
    assert_eq!(light.tokens.surface_base, "#faf7f4");
    assert_eq!(light.tokens.accent_text, "#990000");

    let darker = set_theme("darker".to_string()).expect("darker theme should apply");
    assert_eq!(darker.tokens.theme_attribute, "darker");
    assert_eq!(darker.tokens.surface_base, "#000000");

    // Restore prior global theme setting
    let restore = match original {
        ensemble_theme::AppTheme::Light => "paper-light",
        ensemble_theme::AppTheme::Darker => "darker",
        ensemble_theme::AppTheme::Dark => "dark",
        ensemble_theme::AppTheme::Ao3Reversi => "reversi",
    };
    let _ = set_theme(restore.to_string());
    assert!(get_theme_state().is_ok());
}

#[test]
fn help_topics_contain_no_em_dashes_or_unicode_emoji() {
    let topics = get_help_topics().expect("get_help_topics should succeed");
    assert!(!topics.is_empty());
    for topic in topics {
        assert!(!topic.title.contains('\u{2014}'));
        assert!(!topic.summary.contains('\u{2014}'));
        assert!(!topic.content_html.contains('\u{2014}'));
        assert!(topic.icon.chars().all(|c| c.is_ascii_alphanumeric() || c == '_'));
    }
}
