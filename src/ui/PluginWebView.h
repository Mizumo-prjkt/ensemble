#pragma once

#include "plugins/PluginPermissions.h"
#include <QRegularExpression>
#include <QString>
#include <QUrl>
#include <QWebEnginePage>
#include <QWebEngineProfile>
#include <QWebEngineUrlRequestInfo>
#include <QWebEngineUrlRequestInterceptor>
#include <QWebEngineView>

namespace EnsemblePlugin {

/**
 * @brief Strips all script tags, event handlers, and active script vectors from HTML
 * before it is loaded into the sandboxed plugin webview.
 */
class PluginWebEngineSanitizer {
public:
    static QString sanitize(const QString &rawHtml);
};

/**
 * @brief Intercepts URL requests for the plugin's isolated WebEngine profile.
 * Completely blocks file: and javascript: schemes, enforces domain whitelisting,
 * and logs network activity.
 */
class PluginUrlRequestInterceptor : public QWebEngineUrlRequestInterceptor {
    Q_OBJECT

public:
    explicit PluginUrlRequestInterceptor(const QString &publicId,
                                         const PluginPermissions &perms,
                                         QObject *parent = nullptr);

    void interceptRequest(QWebEngineUrlRequestInfo &info) override;

    void updatePermissions(const PluginPermissions &perms) { m_perms = perms; }

private:
    QString m_publicId;
    PluginPermissions m_perms;
};

/**
 * @brief Sandboxed WebEngine page with JavaScript and local access disabled throughout.
 */
class PluginWebEnginePage : public QWebEnginePage {
    Q_OBJECT

public:
    PluginWebEnginePage(QWebEngineProfile *profile,
                        const QString &publicId,
                        const PluginPermissions &perms,
                        QObject *parent = nullptr);

    void updatePermissions(const PluginPermissions &perms) { m_perms = perms; }

protected:
    bool acceptNavigationRequest(const QUrl &url, NavigationType type, bool isMainFrame) override;
    void javaScriptConsoleMessage(JavaScriptConsoleMessageLevel level, const QString &message, int lineNumber, const QString &sourceID) override;

private:
    QString m_publicId;
    PluginPermissions m_perms;
};

/**
 * @brief High-level sandboxed WebEngineView running in an isolated memory pool and thread context.
 */
class PluginWebView : public QWebEngineView {
    Q_OBJECT

public:
    explicit PluginWebView(const QString &publicId,
                           const PluginPermissions &perms = PluginPermissions(),
                           QWidget *parent = nullptr);
    ~PluginWebView() override;

    const QString &publicId() const noexcept { return m_publicId; }
    void updatePermissions(const PluginPermissions &perms);

    void setSanitizedHtml(const QString &html, const QUrl &baseUrl = QUrl());

    QWebEngineProfile *profile() const noexcept { return m_profile; }
    PluginWebEnginePage *pluginPage() const noexcept { return m_page; }

private:
    QString m_publicId;
    PluginPermissions m_perms;
    QWebEngineProfile *m_profile = nullptr;
    PluginUrlRequestInterceptor *m_interceptor = nullptr;
    PluginWebEnginePage *m_page = nullptr;
};

} // namespace EnsemblePlugin
