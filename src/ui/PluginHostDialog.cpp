#include "PluginHostDialog.h"
#include <QCloseEvent>
#include <QHBoxLayout>
#include <QLabel>
#include <QLineEdit>
#include <QPushButton>
#include <QTextEdit>
#include <QVBoxLayout>

namespace EnsemblePlugin {

PluginHostDialog::PluginHostDialog(const QString &publicId,
                                   const QString &winId,
                                   const QString &title,
                                   int width,
                                   int height,
                                   const PluginPermissions &perms,
                                   QWidget *parent)
    : QDialog(parent)
    , m_publicId(publicId)
    , m_winId(winId)
    , m_perms(perms)
{
    setWindowTitle(QStringLiteral("[%1] %2").arg(publicId, title));
    resize(width, height);
    // Explicitly configure as a top-level independent window with standard controls
    setWindowFlags(Qt::Window | Qt::WindowTitleHint | Qt::WindowCloseButtonHint | Qt::WindowMinMaxButtonsHint);
    setModal(false);
    setWindowModality(Qt::NonModal);
    setAttribute(Qt::WA_DeleteOnClose, true);

    auto *mainLayout = new QVBoxLayout(this);
    mainLayout->setContentsMargins(16, 16, 16, 16);
    mainLayout->setSpacing(10);

    m_contentLayout = new QVBoxLayout();
    m_contentLayout->setSpacing(8);
    mainLayout->addLayout(m_contentLayout);

    mainLayout->addStretch();
}

void PluginHostDialog::addLabel(const QString &text) {
    auto *label = new QLabel(text, this);
    label->setWordWrap(true);
    m_contentLayout->addWidget(label);
}

void PluginHostDialog::addText(const QString &content, bool readOnly) {
    auto *edit = new QTextEdit(this);
    edit->setPlainText(content);
    edit->setReadOnly(readOnly);
    edit->setMinimumHeight(80);
    m_contentLayout->addWidget(edit);
}

void PluginHostDialog::addInput(const QString &placeholder, const QString &defaultText) {
    auto *input = new QLineEdit(this);
    input->setPlaceholderText(placeholder);
    input->setText(defaultText);
    m_inputs.append(input);
    m_contentLayout->addWidget(input);
}

void PluginHostDialog::addButton(const QString &label, const QString &actionName) {
    auto *btn = new QPushButton(label, this);
    connect(btn, &QPushButton::clicked, this, [this, label, actionName]() {
        QVariantMap inputs;
        for (int i = 0; i < m_inputs.size(); ++i) {
            inputs[QStringLiteral("input_%1").arg(i)] = m_inputs.at(i)->text();
            if (i == 0) {
                inputs[QStringLiteral("text")] = m_inputs.at(i)->text();
            }
        }
        emit actionTriggered(m_publicId, m_winId, actionName, inputs);

        // Immediate closing if action or label indicates close/dismiss/cancel
        const QString act = actionName.trimmed();
        const QString lbl = label.trimmed();
        if (act.compare(QStringLiteral("close_window"), Qt::CaseInsensitive) == 0 ||
            act.compare(QStringLiteral("close"), Qt::CaseInsensitive) == 0 ||
            act.compare(QStringLiteral("dismiss"), Qt::CaseInsensitive) == 0 ||
            act.compare(QStringLiteral("cancel"), Qt::CaseInsensitive) == 0 ||
            act.compare(QStringLiteral("exit"), Qt::CaseInsensitive) == 0 ||
            lbl.compare(QStringLiteral("close"), Qt::CaseInsensitive) == 0 ||
            lbl.compare(QStringLiteral("cancel"), Qt::CaseInsensitive) == 0 ||
            lbl.compare(QStringLiteral("dismiss"), Qt::CaseInsensitive) == 0) {
            this->reject();
        }
    });
    m_contentLayout->addWidget(btn);
}

PluginHostDialog::~PluginHostDialog() = default;

void PluginHostDialog::addWebView(const QString &html, int height) {
    auto *wv = new PluginWebView(m_publicId, m_perms, this);
    if (height > 0) {
        wv->setMinimumHeight(height);
        wv->resize(wv->width(), height);
    }
    wv->setSanitizedHtml(html);
    m_webViews.append(wv);
    m_contentLayout->addWidget(wv);
}

void PluginHostDialog::setWebViewHtml(const QString &html) {
    if (!m_webViews.isEmpty() && m_webViews.last()) {
        m_webViews.last()->setSanitizedHtml(html);
    }
}

void PluginHostDialog::clearWidgets() {
    QLayoutItem *child = nullptr;
    while ((child = m_contentLayout->takeAt(0)) != nullptr) {
        if (child->widget()) {
            child->widget()->deleteLater();
        }
        delete child;
    }
    m_inputs.clear();
    m_webViews.clear();
}

void PluginHostDialog::closeEvent(QCloseEvent *event) {
    if (!m_closing) {
        m_closing = true;
        emit dialogClosed(m_winId);
    }
    event->accept();
    QWidget::closeEvent(event);
}

void PluginHostDialog::reject() {
    if (!m_closing) {
        m_closing = true;
        emit dialogClosed(m_winId);
    }
    QDialog::reject();
    this->deleteLater();
}

void PluginHostDialog::accept() {
    if (!m_closing) {
        m_closing = true;
        emit dialogClosed(m_winId);
    }
    QDialog::accept();
    this->deleteLater();
}

} // namespace EnsemblePlugin
