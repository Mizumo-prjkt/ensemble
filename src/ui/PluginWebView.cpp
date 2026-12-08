#include "PluginWebView.h"
#include "plugins/PluginManager.h"
#include <QWebEngineSettings>
#include <QSizePolicy>

namespace EnsemblePlugin {

// -------------------------------------------------------------
// PluginWebEngineSanitizer
// -------------------------------------------------------------
QString PluginWebEngineSanitizer::sanitize(const QString &rawHtml) {
    if (rawHtml.isEmpty()) return QString();

    QString result = rawHtml;

    // 1. Remove complete <script ...>...</script> blocks (including multiline content)
    static const QRegularExpression scriptBlockRe(
        QStringLiteral(R"(<script\b[^>]*>[\s\S]*?<\/script\s*>)"),
        QRegularExpression::CaseInsensitiveOption);
    result.replace(scriptBlockRe, QString());

    // 2. Remove unclosed <script ...> tags
    static const QRegularExpression unclosedScriptRe(
        QStringLiteral(R"(<script\b[^>]*>)"),
        QRegularExpression::CaseInsensitiveOption);
    result.replace(unclosedScriptRe, QString());

    // 3. Remove <iframe>, <object>, <embed>, <applet> tags and content
    static const QRegularExpression iframeBlockRe(
        QStringLiteral(R"(<iframe\b[^>]*>[\s\S]*?<\/iframe\s*>)"),
        QRegularExpression::CaseInsensitiveOption);
    result.replace(iframeBlockRe, QString());
    static const QRegularExpression iframeTagRe(
        QStringLiteral(R"(<iframe\b[^>]*\/?>)"),
        QRegularExpression::CaseInsensitiveOption);
    result.replace(iframeTagRe, QString());

    static const QRegularExpression objectBlockRe(
        QStringLiteral(R"(<(?:object|embed|applet)\b[^>]*>[\s\S]*?<\/(?:object|embed|applet)\s*>)"),
        QRegularExpression::CaseInsensitiveOption);
    result.replace(objectBlockRe, QString());
    static const QRegularExpression objectTagRe(
        QStringLiteral(R"(<(?:object|embed|applet)\b[^>]*\/?>)"),
        QRegularExpression::CaseInsensitiveOption);
    result.replace(objectTagRe, QString());

    // 4. Strip inline event handlers: onload=, onclick=, onerror=, etc.
    static const QRegularExpression onEventRe(
        QStringLiteral(R"(\s*\bon[a-zA-Z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))"),
        QRegularExpression::CaseInsensitiveOption);
    result.replace(onEventRe, QString());

    // 5. Strip javascript: pseudo-protocol URIs in any attribute
    static const QRegularExpression jsUriRe(
        QStringLiteral(R"((?:href|src|action|data)\s*=\s*["']?\s*javascript:[^"'>\s]*)"),
        QRegularExpression::CaseInsensitiveOption);
    result.replace(jsUriRe, QStringLiteral("href=\"#\""));

    // 6. Strip vbscript: pseudo-protocol
    static const QRegularExpression vbUriRe(
        QStringLiteral(R"((?:href|src|action|data)\s*=\s*["']?\s*vbscript:[^"'>\s]*)"),
        QRegularExpression::CaseInsensitiveOption);
    result.replace(vbUriRe, QStringLiteral("href=\"#\""));

    return result;
}

// -------------------------------------------------------------
// PluginUrlRequestInterceptor
// -------------------------------------------------------------
PluginUrlRequestInterceptor::PluginUrlRequestInterceptor(const QString &publicId,
                                                         const PluginPermissions &perms,
                                                         QObject *parent)
    : QWebEngineUrlRequestInterceptor(parent)
    , m_publicId(publicId)
    , m_perms(perms)
{
}

void PluginUrlRequestInterceptor::interceptRequest(QWebEngineUrlRequestInfo &info) {
    const QUrl url = info.requestUrl();
    const QString scheme = url.scheme().toLower();

    // 1. Strict blocking of javascript: and file: schemes
    if (scheme == QStringLiteral("javascript") || scheme == QStringLiteral("file")) {
        info.block(true);
        return;
    }

    // 2. Allow local data/about/blob schemes for document layout
    if (scheme == QStringLiteral("data") || scheme == QStringLiteral("about") || scheme == QStringLiteral("blob")) {
        return;
    }

    // 3. For remote HTTP/HTTPS requests (e.g. <img> or <link>)
    if (scheme == QStringLiteral("http") || scheme == QStringLiteral("https")) {
        if (!m_perms.allowNetwork) {
            info.block(true);
            return;
        }

        const QString host = url.host().toLower();
        if (!m_perms.isDomainAllowed(host)) {
            info.block(true);
            return;
        }

        // Domain allowed: log network activity
        PluginManager::instance().recordNetworkActivity(m_publicId, 1, 0, 0, url.toString(), QStringLiteral("WebView Resource"));
        return;
    }

    // Block all other unknown schemes
    info.block(true);
}

// -------------------------------------------------------------
// PluginWebEnginePage
// -------------------------------------------------------------
PluginWebEnginePage::PluginWebEnginePage(QWebEngineProfile *profile,
                                         const QString &publicId,
                                         const PluginPermissions &perms,
                                         QObject *parent)
    : QWebEnginePage(profile, parent)
    , m_publicId(publicId)
    , m_perms(perms)
{
    // Completely disable JavaScript and unsafe capabilities throughout
    auto *s = settings();
    s->setAttribute(QWebEngineSettings::JavascriptEnabled, false);
    s->setAttribute(QWebEngineSettings::JavascriptCanOpenWindows, false);
    s->setAttribute(QWebEngineSettings::JavascriptCanAccessClipboard, false);
    s->setAttribute(QWebEngineSettings::LocalContentCanAccessRemoteUrls, false);
    s->setAttribute(QWebEngineSettings::LocalContentCanAccessFileUrls, false);
    s->setAttribute(QWebEngineSettings::AllowRunningInsecureContent, false);
    s->setAttribute(QWebEngineSettings::PluginsEnabled, false);
    s->setAttribute(QWebEngineSettings::WebGLEnabled, false);
    s->setAttribute(QWebEngineSettings::Accelerated2dCanvasEnabled, false);
}

bool PluginWebEnginePage::acceptNavigationRequest(const QUrl &url, NavigationType type, bool isMainFrame) {
    Q_UNUSED(type);
    Q_UNUSED(isMainFrame);
    const QString scheme = url.scheme().toLower();

    // Disallow javascript: or file: entirely
    if (scheme == QStringLiteral("javascript") || scheme == QStringLiteral("file")) {
        return false;
    }

    // Allow data: or about:blank initial content load
    if (scheme == QStringLiteral("data") || scheme == QStringLiteral("about") || url.isEmpty()) {
        return true;
    }

    // Block in-view navigation for any links
    return false;
}

void PluginWebEnginePage::javaScriptConsoleMessage(JavaScriptConsoleMessageLevel level,
                                                   const QString &message,
                                                   int lineNumber,
                                                   const QString &sourceID) {
    Q_UNUSED(level);
    Q_UNUSED(message);
    Q_UNUSED(lineNumber);
    Q_UNUSED(sourceID);
}

// -------------------------------------------------------------
// PluginWebView
// -------------------------------------------------------------
PluginWebView::PluginWebView(const QString &publicId,
                             const PluginPermissions &perms,
                             QWidget *parent)
    : QWebEngineView(parent)
    , m_publicId(publicId)
    , m_perms(perms)
{
    // Create dedicated off-the-record profile per plugin webview
    // This provides an isolated memory pool and independent Chromium renderer context
    m_profile = new QWebEngineProfile(this);
    m_interceptor = new PluginUrlRequestInterceptor(m_publicId, m_perms, m_profile);
    m_profile->setUrlRequestInterceptor(m_interceptor);

    m_page = new PluginWebEnginePage(m_profile, m_publicId, m_perms, this);
    setPage(m_page);

    setSizePolicy(QSizePolicy::Expanding, QSizePolicy::Expanding);
}

PluginWebView::~PluginWebView() {
}

void PluginWebView::updatePermissions(const PluginPermissions &perms) {
    m_perms = perms;
    if (m_interceptor) m_interceptor->updatePermissions(perms);
    if (m_page) m_page->updatePermissions(perms);
}

void PluginWebView::setSanitizedHtml(const QString &html, const QUrl &baseUrl) {
    QString cleanHtml = PluginWebEngineSanitizer::sanitize(html);
    setHtml(cleanHtml, baseUrl);
}

} // namespace EnsemblePlugin
