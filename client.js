window.__ModuleLoader__.load({
  id: '@local/dsh-auto-memory',
  factory(require) {
    const React = require('react')
    const ReactDOM = require('react-dom')
    const h = React.createElement
    const { useCallback, useEffect, useMemo, useRef, useState } = React

    const NS = 'auto-memory'
    const API_BASE = '/api/auto-memory'
    const CATEGORY_IDS = ['profile', 'preference', 'project', 'goal', 'relationship', 'other']

    const STRINGS = {
      en: {
        'trigger.aria': 'Open auto memory',
        'trigger.label': 'Memory',
        'trigger.count': '{count} saved',
        'panel.title': 'Memory',
        'panel.subtitle': 'Facts and preferences your assistant remembers across conversations.',
        'panel.close': 'Close memory panel',
        'status.auto': 'Automatic memory',
        'status.on': 'On',
        'status.off': 'Off',
        'status.unknown': 'Status unavailable',
        'status.unavailable': 'Memory status cannot be read right now.',
        'status.running': 'Reviewing a conversation…',
        'status.lastRun': 'Last review {time} · {summary}',
        'status.never': 'No automatic review has run yet.',
        'status.model': 'Review model: {model}',
        'status.lastModel': 'Last review model: {model}',
        'status.modelFollow': 'Review model follows the current session.',
        'status.toggleOn': 'Turn automatic memory on',
        'status.toggleOff': 'Turn automatic memory off',
        'status.toggleLabel': 'Automatic memory',
        'status.offHint': 'Off: no automatic review or injection. Existing memories stay; you and the memory tool can still manage them.',
        'panel.searchPlaceholder': 'Search memories…',
        'panel.searchAria': 'Search memories',
        'panel.clearSearch': 'Clear search',
        'panel.add': 'Add memory',
        'panel.addAria': 'Add a memory',
        'category.all': 'All',
        'category.profile': 'Profile',
        'category.preference': 'Preferences',
        'category.project': 'Projects',
        'category.goal': 'Goals',
        'category.relationship': 'Relationships',
        'category.other': 'Other',
        'origin.auto': 'Auto',
        'origin.manual': 'Manual',
        'card.pinned': 'Pinned',
        'card.updated': 'Updated {time}',
        'card.pin': 'Pin memory so it is always preferred',
        'card.unpin': 'Unpin memory',
        'card.edit': 'Edit memory',
        'card.delete': 'Delete memory',
        'card.confirmTitle': 'Delete this memory?',
        'card.confirmDescription': 'This cannot be undone.',
        'card.cancel': 'Cancel',
        'card.confirmDelete': 'Delete',
        'card.deleting': 'Deleting…',
        'card.pinBusy': 'Updating…',
        'editor.addTitle': 'Add a memory',
        'editor.editTitle': 'Edit memory',
        'editor.hint': 'Write one standalone, concise fact. Never store passwords or keys. Ctrl/⌘+Enter saves.',
        'editor.contentLabel': 'Memory',
        'editor.contentPlaceholder': 'e.g. The user prefers unsweetened oolong tea.',
        'editor.categoryLabel': 'Category',
        'editor.pinLabel': 'Pin — always prefer this memory when relevant',
        'editor.save': 'Save',
        'editor.saving': 'Saving…',
        'editor.cancel': 'Cancel',
        'editor.charCount': '{count}/{max}',
        'form.contentRequired': 'Enter some content for this memory.',
        'form.tooLong': 'Memory content must be at most {max} characters.',
        'form.unsaved': 'You have unsaved changes. Save or cancel before closing.',
        'empty.title': 'No memories yet',
        'empty.description': 'After a few turns, facts worth keeping will appear here automatically. You can also add one yourself.',
        'empty.add': 'Add your first memory',
        'filtered.title': 'No matching memories',
        'filtered.description': 'Try another keyword or category.',
        'filtered.clear': 'Clear filters',
        'loading': 'Loading memories…',
        'error.title': 'Could not load memory',
        'error.retry': 'Retry',
        'error.duplicate': 'An identical memory already exists. Edit that one instead.',
        'error.capacity': 'The memory limit has been reached. Delete a memory first.',
        'error.invalidContent': 'The memory content is invalid or too long.',
        'error.invalidCategory': 'That category is not valid.',
        'error.notFound': 'That memory no longer exists. It may have been deleted.',
        'error.forbidden': 'This connection is not allowed to manage memory.',
        'error.tooLong': 'The request was too large.',
        'error.network': 'Could not reach the memory service. Check that the plugin is enabled.',
        'error.unsupported': 'The memory service rejected the request format.',
        'error.invalidRequest': 'The request was not valid.',
        'error.generic': 'Something went wrong: {message}',
        'notice.added': 'Memory added',
        'notice.updated': 'Memory updated',
        'notice.deleted': 'Memory deleted',
        'notice.pinned': 'Memory pinned',
        'notice.unpinned': 'Memory unpinned',
        'notice.autoOn': 'Automatic memory turned on',
        'notice.autoOff': 'Automatic memory turned off',
        'footer.count': '{shown} of {total} memories',
        'footer.capacity': 'Limit {capacity}',
        'footer.unlimited': 'No limit',
        'footer.atCapacity': 'Limit reached — delete a memory before adding more',
        'footer.hint': 'Reviews send this turn and existing memories to the review model; memories stay on this device and remain editable.',
        'run.added': '{count} added',
        'run.updated': '{count} updated',
        'run.deleted': '{count} deleted',
        'run.skipped': '{count} skipped',
        'run.noChange': 'Nothing new to save',
        'run.sep': ', ',
        'run.capacity': 'memory limit reached',
        'run.timeout': 'review timed out',
        'run.invalidOutput': 'the model returned an unreadable answer',
        'run.noModel': 'no review model was available',
        'run.modelError': 'the review model call failed',
        'run.error': 'review failed',
        'time.justNow': 'just now',
        'time.minutesAgo': '{count} min ago',
        'time.hoursAgo': '{count} h ago',
        'time.daysAgo': '{count} d ago',
      },
      zh: {
        'trigger.aria': '打开自动记忆',
        'trigger.label': '记忆',
        'trigger.count': '{count} 条',
        'panel.title': '记忆',
        'panel.subtitle': '自动记住值得长期保留的信息，让每次对话都更懂你。',
        'panel.close': '关闭记忆面板',
        'status.auto': '自动记忆',
        'status.on': '已开启',
        'status.off': '已关闭',
        'status.unknown': '状态不可用',
        'status.unavailable': '暂时无法读取自动记忆状态。',
        'status.running': '正在整理对话…',
        'status.lastRun': '上次整理 {time} · {summary}',
        'status.never': '尚未自动整理过。',
        'status.model': '整理模型：{model}',
        'status.lastModel': '上次整理模型：{model}',
        'status.modelFollow': '整理模型跟随当前会话。',
        'status.toggleOn': '开启自动记忆',
        'status.toggleOff': '关闭自动记忆',
        'status.toggleLabel': '自动记忆',
        'status.offHint': '已关闭：不自动整理，也不自动注入；已有记忆会保留，仍可手动管理和调用记忆工具。',
        'panel.searchPlaceholder': '搜索记忆…',
        'panel.searchAria': '搜索记忆',
        'panel.clearSearch': '清除搜索',
        'panel.add': '添加记忆',
        'panel.addAria': '添加一条记忆',
        'category.all': '全部',
        'category.profile': '个人资料',
        'category.preference': '偏好',
        'category.project': '项目',
        'category.goal': '目标',
        'category.relationship': '关系',
        'category.other': '其他',
        'origin.auto': '自动记住',
        'origin.manual': '手动添加',
        'card.pinned': '已置顶',
        'card.updated': '更新于 {time}',
        'card.pin': '置顶记忆，始终优先带入对话',
        'card.unpin': '取消置顶',
        'card.edit': '编辑记忆',
        'card.delete': '删除记忆',
        'card.confirmTitle': '删除这条记忆？',
        'card.confirmDescription': '删除后无法恢复。',
        'card.cancel': '取消',
        'card.confirmDelete': '删除',
        'card.deleting': '正在删除…',
        'card.pinBusy': '正在更新…',
        'editor.addTitle': '添加记忆',
        'editor.editTitle': '编辑记忆',
        'editor.hint': '写成独立、简洁的事实，例如“用户偏好简洁的沟通风格”。请勿保存密码或密钥；Ctrl/⌘+Enter 保存。',
        'editor.contentLabel': '记忆内容',
        'editor.contentPlaceholder': '例如：用户喜欢喝无糖乌龙茶。',
        'editor.categoryLabel': '分类',
        'editor.pinLabel': '置顶，始终优先带入对话',
        'editor.save': '保存',
        'editor.saving': '正在保存…',
        'editor.cancel': '取消',
        'editor.charCount': '{count}/{max}',
        'form.contentRequired': '请输入记忆内容。',
        'form.tooLong': '记忆内容最多 {max} 个字符。',
        'form.unsaved': '有未保存的修改，请先保存或取消。',
        'empty.title': '还没有记忆',
        'empty.description': '聊几轮后，值得长期保留的信息会自动出现在这里；也可以手动添加。',
        'empty.add': '添加第一条记忆',
        'filtered.title': '没有找到匹配的记忆',
        'filtered.description': '换个关键词或分类试试。',
        'filtered.clear': '清除筛选',
        'loading': '正在加载记忆…',
        'error.title': '加载记忆失败',
        'error.retry': '重试',
        'error.duplicate': '已存在完全相同的记忆，可以直接编辑那一条。',
        'error.capacity': '记忆数量已达上限，请先删除一条。',
        'error.invalidContent': '记忆内容无效或过长。',
        'error.invalidCategory': '分类无效。',
        'error.notFound': '这条记忆已不存在，可能刚刚被删除。',
        'error.forbidden': '当前访问身份无法管理记忆。',
        'error.tooLong': '请求内容过大。',
        'error.network': '无法连接到自动记忆服务，请确认插件已启用。',
        'error.unsupported': '记忆服务不支持该请求格式。',
        'error.invalidRequest': '请求无效。',
        'error.generic': '操作失败：{message}',
        'notice.added': '已添加记忆',
        'notice.updated': '已保存修改',
        'notice.deleted': '已删除记忆',
        'notice.pinned': '已置顶',
        'notice.unpinned': '已取消置顶',
        'notice.autoOn': '已开启自动记忆',
        'notice.autoOff': '已关闭自动记忆',
        'footer.count': '{shown} / {total} 条记忆',
        'footer.capacity': '上限 {capacity}',
        'footer.unlimited': '不限量',
        'footer.atCapacity': '已达上限，请先删除一条再添加',
        'footer.hint': '整理会把本轮对话与已有记忆发送给整理模型；记忆保存在本机，可随时编辑或删除。',
        'run.added': '新增 {count} 条',
        'run.updated': '更新 {count} 条',
        'run.deleted': '删除 {count} 条',
        'run.skipped': '跳过 {count} 条',
        'run.noChange': '无需保存',
        'run.sep': '，',
        'run.capacity': '已达数量上限',
        'run.timeout': '整理超时',
        'run.invalidOutput': '模型返回格式无效',
        'run.noModel': '未找到可用的整理模型',
        'run.modelError': '模型调用失败',
        'run.error': '整理失败',
        'time.justNow': '刚刚',
        'time.minutesAgo': '{count} 分钟前',
        'time.hoursAgo': '{count} 小时前',
        'time.daysAgo': '{count} 天前',
      },
    }

    class ApiError extends Error {
      constructor(code, message, status) {
        super(message)
        this.name = 'ApiError'
        this.code = code
        this.status = status
      }
    }

    async function apiRequest(path, options, signal) {
      let response
      try {
        response = await fetch(API_BASE + path, {
          credentials: 'same-origin',
          ...options,
          signal,
        })
      } catch (error) {
        if (signal && signal.aborted) throw error
        throw new ApiError('network', error instanceof Error ? error.message : String(error), 0)
      }
      let payload = null
      try {
        payload = await response.json()
      } catch {
        payload = null
      }
      if (!response.ok || payload === null || payload.ok !== true) {
        const info = payload && payload.error ? payload.error : {}
        throw new ApiError(info.code || 'http_error', info.message || ('HTTP ' + response.status), response.status)
      }
      return payload
    }

    function apiGet(path, signal) {
      return apiRequest(path, { method: 'GET' }, signal)
    }

    function apiPost(path, body, signal) {
      return apiRequest(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }, signal)
    }

    function stateFromPayload(payload) {
      const stats = payload.stats || { total: 0, pinned: 0, auto: 0, manual: 0, capacity: 1_000_000, unlimited: true }
      return {
        memories: Array.isArray(payload.memories) ? payload.memories : [],
        stats: { ...stats, unlimited: stats.unlimited === true },
        auto: payload.auto || { enabled: true, running: false, lastRun: null },
        model: payload.model || null,
        config: payload.config || { maxMemories: 0, maxContentChars: 500, maxInjected: 8 },
      }
    }

    function errorKey(error) {
      const code = error && typeof error === 'object' ? error.code : undefined
      switch (code) {
        case 'duplicate': return 'error.duplicate'
        case 'capacity': return 'error.capacity'
        case 'invalid_content': return 'error.invalidContent'
        case 'invalid_category': return 'error.invalidCategory'
        case 'not_found': return 'error.notFound'
        case 'forbidden': return 'error.forbidden'
        case 'payload_too_large': return 'error.tooLong'
        case 'network': return 'error.network'
        case 'unsupported_media_type': return 'error.unsupported'
        case 'invalid_request':
        case 'invalid_action':
        case 'bad_request': return 'error.invalidRequest'
        default: return null
      }
    }

    function localizeError(error, t) {
      const key = errorKey(error)
      if (key !== null) return t(key)
      const message = error && typeof error === 'object' && error.message ? String(error.message) : ''
      return t('error.generic', { message: message || 'unknown error' })
    }

    function contentSnippet(text, max = 34) {
      const clean = String(text ?? '').replace(/\s+/g, ' ').trim()
      return clean.length > max ? clean.slice(0, max - 1) + '…' : clean
    }

    function formatRelative(timestamp, t) {
      if (!Number.isFinite(timestamp)) return ''
      const difference = Math.max(0, Date.now() - timestamp)
      if (difference < 45_000) return t('time.justNow')
      if (difference < 3_600_000) return t('time.minutesAgo', { count: Math.max(1, Math.round(difference / 60_000)) })
      if (difference < 86_400_000) return t('time.hoursAgo', { count: Math.max(1, Math.round(difference / 3_600_000)) })
      if (difference < 7 * 86_400_000) return t('time.daysAgo', { count: Math.max(1, Math.round(difference / 86_400_000)) })
      try {
        return new Date(timestamp).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })
      } catch {
        return new Date(timestamp).toISOString().slice(0, 10)
      }
    }

    function lastRunSummary(run, t) {
      if (!run || typeof run !== 'object') return ''
      if (run.status === 'error') {
        let key = 'run.error'
        if (run.code === 'timeout') key = 'run.timeout'
        else if (run.code === 'invalid_output') key = 'run.invalidOutput'
        else if (run.code === 'no_model') key = 'run.noModel'
        else if (run.code === 'model_error') key = 'run.modelError'
        return t(key)
      }
      const parts = []
      if (run.added > 0) parts.push(t('run.added', { count: run.added }))
      if (run.updated > 0) parts.push(t('run.updated', { count: run.updated }))
      if (run.deleted > 0) parts.push(t('run.deleted', { count: run.deleted }))
      if (parts.length === 0) parts.push(t('run.noChange'))
      let summary = parts.join(t('run.sep'))
      if (run.code === 'capacity') summary += t('run.sep') + t('run.capacity')
      return summary
    }

    function IconBase({ size, children }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round', strokeLinejoin: 'round',
        'aria-hidden': true, focusable: false,
      }, children)
    }

    function MemoryGlyph({ size = 18 }) {
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', fill: 'none',
        'aria-hidden': true, focusable: false,
      },
      h('path', {
        d: 'M6.5 4.5C6.5 3.67 7.17 3 8 3h8c.83 0 1.5.67 1.5 1.5V21l-5.5-3.55L6.5 21V4.5Z',
        fill: 'url(#am-glyph-gradient)',
      }),
      h('path', {
        d: 'M12 6.2l1.02 2.48L15.5 9.7l-2.48 1.02L12 13.2l-1.02-2.48L8.5 9.7l2.48-1.02L12 6.2Z',
        fill: '#fff', fillOpacity: 0.94,
      }),
      h('defs', null, h('linearGradient', {
        id: 'am-glyph-gradient', x1: '8', y1: '3', x2: '17', y2: '21', gradientUnits: 'userSpaceOnUse',
      },
      h('stop', { stopColor: '#8c85ff' }),
      h('stop', { offset: '1', stopColor: '#5266e8' }))),
      )
    }

    function XIcon({ size = 16 }) {
      return h(IconBase, { size }, h('path', { d: 'M6 6l12 12M18 6L6 18' }))
    }

    function SearchIcon({ size = 16 }) {
      return h(IconBase, { size }, h('circle', { cx: 10.5, cy: 10.5, r: 6 }), h('path', { d: 'M15 15l4.5 4.5' }))
    }

    function PlusIcon({ size = 16 }) {
      return h(IconBase, { size }, h('path', { d: 'M12 5v14M5 12h14' }))
    }

    function EditIcon({ size = 15 }) {
      return h(IconBase, { size }, h('path', { d: 'M4.5 19.5l3.8-.8L19 8a1.8 1.8 0 0 0 0-2.5l-.5-.5A1.8 1.8 0 0 0 16 5L5.3 15.7l-.8 3.8Z' }), h('path', { d: 'M14.5 6.5l3 3' }))
    }

    function TrashIcon({ size = 15 }) {
      return h(IconBase, { size }, h('path', { d: 'M5 7h14M10 11v6M14 11v6M7 7l.8 12h8.4L17 7M9.5 7V4.5h5V7' }))
    }

    function PinIcon({ size = 15, filled = false }) {
      return h(IconBase, { size },
        h('path', {
          d: 'M8 4h8l-1.2 5.2 2.7 2.7v1.6H6.5v-1.6l2.7-2.7L8 4Z',
          fill: filled ? 'currentColor' : 'none',
        }),
        h('path', { d: 'M12 13.5V21' }),
      )
    }

    function AlertIcon({ size = 15 }) {
      return h(IconBase, { size }, h('circle', { cx: 12, cy: 12, r: 9 }), h('path', { d: 'M12 7.5v5.5M12 16.4v.1' }))
    }

    const CSS = `
      .am-root { flex: none; width: 100%; display: flex; align-items: center; }
      .am-trigger {
        box-sizing: border-box; display: inline-flex; align-items: center; gap: 8px; width: 100%;
        height: 42px; margin: -2px; padding: 0 10px 0 8px; border: none; border-radius: 12px;
        background: transparent; color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 14px;
        line-height: 20px; text-align: left; cursor: pointer; overflow: hidden;
      }
      .am-trigger:hover { background: var(--dsw-alias-interactive-bg-hover); }
      .am-trigger:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: -2px; }
      .am-trigger-icon { flex: none; display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; }
      .am-trigger-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .am-trigger-count { flex: none; margin-left: auto; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
      .am-trigger.rail { width: 36px; height: 36px; margin: 0; padding: 0; justify-content: center; border-radius: 50%; }
      .am-overlay {
        position: fixed; inset: 0; z-index: 1000; display: flex; align-items: center; justify-content: center;
        box-sizing: border-box; padding: max(24px, var(--dsh-frame-overlay-top, 24px)) 24px;
        background: var(--dsw-alias-bg-mask-1, rgba(0, 0, 0, 0.38));
        -webkit-backdrop-filter: var(--dsw-mask-blur, blur(6px)); backdrop-filter: var(--dsw-mask-blur, blur(6px));
        animation: am-fade-in var(--ds-transition-duration, 140ms) ease-out;
      }
      @keyframes am-fade-in { from { opacity: 0; } to { opacity: 1; } }
      @keyframes am-dialog-in { from { opacity: 0; transform: translateY(6px) scale(0.99); } to { opacity: 1; transform: none; } }
      @keyframes am-spin { to { transform: rotate(360deg); } }
      .am-dialog {
        box-sizing: border-box; position: relative; display: flex; flex-direction: column; width: min(820px, 100%);
        height: min(720px, calc(100vh - 48px)); max-height: 100%; overflow: hidden;
        border: 0; border-radius: var(--dsw-radius-panel, 16px);
        background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary);
        box-shadow: var(--dsw-elevation-prominent, 0 18px 60px rgba(0, 0, 0, 0.25));
        font-family: inherit; font-size: 14px; line-height: 20px;
        animation: am-dialog-in var(--ds-transition-duration, 140ms) ease-out;
      }
      .am-dialog:focus { outline: none; }
      @media (prefers-reduced-motion: reduce) { .am-overlay, .am-dialog { animation: none; } .am-spinner { animation: none !important; } }
      .am-header { flex: none; display: flex; align-items: flex-start; gap: 12px; padding: 20px 24px 12px; }
      .am-header-icon { flex: none; width: 34px; height: 34px; display: flex; align-items: center; justify-content: center; border-radius: 10px; background: var(--dsw-alias-bg-layer-1); }
      .am-header-main { flex: 1; min-width: 0; }
      .am-title { margin: 0; font-size: 18px; line-height: 24px; font-weight: 600; letter-spacing: -0.01em; }
      .am-subtitle { margin: 3px 0 0; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .am-icon-button {
        flex: none; display: inline-flex; align-items: center; justify-content: center; width: 28px; height: 28px;
        padding: 0; border: none; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); cursor: pointer;
      }
      .am-icon-button:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .am-icon-button:disabled { opacity: 0.4; cursor: not-allowed; }
      .am-icon-button:focus-visible, .am-button:focus-visible, .am-tab:focus-visible, .am-switch:focus-visible, .am-check:focus-visible, .am-select:focus-visible, .am-input:focus-visible, .am-textarea:focus-visible, .am-search-clear:focus-visible {
        outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px;
      }
      .am-status {
        flex: none; margin: 0 24px; padding: 10px 12px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 12px;
        background: var(--dsw-alias-bg-layer-1); display: flex; flex-wrap: wrap; align-items: center; column-gap: 10px; row-gap: 6px;
      }
      .am-status-main { flex: 1 1 260px; min-width: 0; display: flex; flex-wrap: wrap; align-items: center; column-gap: 8px; row-gap: 2px; }
      .am-status-dot { width: 7px; height: 7px; flex: none; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
      .am-status-dot.on { background: var(--dsw-alias-state-success-primary); }
      .am-status-dot.busy { background: var(--dsw-alias-brand-primary); }
      .am-status-label { font-size: 13px; font-weight: 500; }
      .am-status-state { font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .am-status-running { display: inline-flex; align-items: center; gap: 5px; font-size: 12px; color: var(--dsw-alias-label-secondary); }
      .am-status-detail { flex: 1 1 100%; display: flex; flex-wrap: wrap; gap: 4px 14px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .am-status-detail span { overflow-wrap: anywhere; }
      .am-run-error { display: inline-flex; align-items: flex-start; gap: 4px; color: var(--dsw-alias-state-error-primary); }
      .am-run-error svg { flex: none; margin-top: 3px; }
      .am-off-hint { color: var(--dsw-alias-label-secondary); }
      .am-spinner { width: 12px; height: 12px; border-radius: 50%; border: 1.6px solid currentColor; border-top-color: transparent; animation: am-spin 800ms linear infinite; flex: none; }
      .am-switch-wrap { display: inline-flex; align-items: center; gap: 8px; flex: none; }
      .am-switch {
        position: relative; flex: none; width: 36px; height: 20px; padding: 0; border: none; border-radius: 999px; cursor: pointer;
        background: var(--dsw-alias-border-l3, rgba(128, 128, 128, 0.35)); transition: background 120ms ease;
      }
      .am-switch[aria-checked="true"] { background: var(--dsw-alias-brand-primary); }
      .am-switch:disabled { opacity: 0.5; cursor: not-allowed; }
      .am-switch-thumb {
        position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%;
        background: var(--dsw-alias-switch-thumb, #fff); transition: transform 120ms ease, background 120ms ease;
      }
      .am-switch[aria-checked="true"] .am-switch-thumb { background: var(--dsw-alias-label-primary-foreground, #fff); transform: translateX(16px); }
      @media (prefers-reduced-motion: reduce) { .am-switch, .am-switch-thumb { transition: none; } }
      .am-toolbar { flex: none; display: flex; align-items: center; gap: 8px; padding: 14px 24px 10px; }
      .am-search {
        flex: 1; min-width: 0; display: flex; align-items: center; gap: 7px; height: 36px; padding: 0 8px 0 11px;
        border: 0.5px solid var(--dsw-alias-border-l4, var(--dsw-alias-border-l2)); border-radius: 10px; background: var(--dsw-alias-bg-layer-1);
        color: var(--dsw-alias-label-tertiary);
      }
      .am-search:focus-within { border-color: var(--dsw-alias-brand-primary); }
      .am-input { flex: 1; min-width: 0; height: 34px; border: none; outline: none; background: transparent; color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; }
      .am-input::placeholder, .am-textarea::placeholder { color: var(--dsw-alias-label-secondary); opacity: 1; }
      .am-input:focus-visible { outline: none; }
      .am-input::-webkit-search-cancel-button, .am-input::-webkit-search-decoration { -webkit-appearance: none; appearance: none; display: none; }
      .am-search-clear { flex: none; width: 24px; height: 24px; border: none; border-radius: 6px; background: transparent; color: var(--dsw-alias-label-tertiary); display: inline-flex; align-items: center; justify-content: center; cursor: pointer; padding: 0; }
      .am-search-clear:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .am-button {
        box-sizing: border-box; display: inline-flex; align-items: center; justify-content: center; gap: 5px; height: 36px; padding: 0 13px;
        border: none; border-radius: 10px; cursor: pointer; font-family: inherit; font-size: 13px; line-height: 18px; font-weight: 500; white-space: nowrap;
      }
      .am-button:disabled { opacity: 0.45; cursor: not-allowed; }
      .am-button.primary { background: var(--dsw-alias-button-primary-fill, var(--dsw-alias-brand-primary)); color: var(--dsw-alias-label-primary-foreground, #fff); }
      .am-button.primary:hover:not(:disabled) { background: var(--dsw-alias-button-primary-hover, var(--dsw-alias-brand-primary)); }
      .am-button.outline { background: transparent; color: var(--dsw-alias-label-primary); box-shadow: inset 0 0 0 var(--dsh-hairline-width, 0.5px) var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); }
      .am-button.outline:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); }
      .am-button.ghost { background: transparent; color: var(--dsw-alias-label-secondary); }
      .am-button.ghost:hover:not(:disabled) { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .am-button.danger { background: var(--dsw-alias-state-error-primary); color: var(--dsw-alias-label-primary-foreground, #fff); }
      .am-button.danger:hover:not(:disabled) { filter: brightness(1.06); }
      .am-button.small { height: 28px; padding: 0 10px; border-radius: 8px; font-size: 12px; }
      .am-tabs { flex: none; display: flex; gap: 6px; padding: 0 24px 10px; overflow-x: auto; scrollbar-width: none; }
      .am-tabs::-webkit-scrollbar { display: none; }
      .am-tab {
        flex: none; display: inline-flex; align-items: center; gap: 5px; height: 28px; padding: 0 10px; border: 0.5px solid transparent;
        border-radius: 999px; background: transparent; color: var(--dsw-alias-label-secondary); font-family: inherit; font-size: 12px; line-height: 18px; cursor: pointer; white-space: nowrap;
      }
      .am-tab:hover { background: var(--dsw-alias-interactive-bg-hover); color: var(--dsw-alias-label-primary); }
      .am-tab[aria-pressed="true"] { background: var(--dsw-alias-bg-layer-1); border-color: var(--dsw-alias-border-l2); color: var(--dsw-alias-label-primary); font-weight: 500; }
      .am-tab-count { font-size: 12px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
      .am-content { flex: 1; min-height: 0; overflow-y: auto; padding: 0 24px 16px; overscroll-behavior: contain; scrollbar-gutter: stable; }
      .am-banner { flex: none; display: flex; align-items: flex-start; gap: 8px; margin: 0 24px 10px; padding: 10px 12px; border-radius: 10px; background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 9%, transparent); color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
      .am-banner-icon { flex: none; margin-top: 2px; }
      .am-banner-text { flex: 1; min-width: 0; overflow-wrap: anywhere; }
      .am-banner .am-button { flex: none; }
      .am-loading { display: flex; align-items: center; justify-content: center; gap: 8px; padding: 42px 0; color: var(--dsw-alias-label-secondary); font-size: 13px; }
      .am-empty { display: flex; flex-direction: column; align-items: center; text-align: center; padding: 42px 20px 34px; color: var(--dsw-alias-label-secondary); }
      .am-empty-icon { width: 46px; height: 46px; border-radius: 14px; background: var(--dsw-alias-bg-layer-1); display: flex; align-items: center; justify-content: center; margin-bottom: 12px; color: var(--dsw-alias-brand-primary); }
      .am-empty-title { margin: 0; font-size: 15px; line-height: 22px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .am-empty-description { margin: 5px 0 14px; max-width: 380px; font-size: 12px; line-height: 19px; color: var(--dsw-alias-label-secondary); }
      .am-card { display: flex; align-items: flex-start; gap: 12px; padding: 13px 14px 12px 16px; border: 0.5px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-1); }
      .am-card + .am-card { margin-top: 8px; }
      .am-card.editing, .am-card.adding { border-color: var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-1); }
      .am-card-main { flex: 1; min-width: 0; }
      .am-card-content { margin: 0; font-size: 14px; line-height: 22px; color: var(--dsw-alias-label-primary); white-space: pre-wrap; overflow-wrap: anywhere; }
      .am-card-meta { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 8px; margin-top: 8px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .am-chip { display: inline-flex; align-items: center; height: 20px; padding: 0 7px; border-radius: 6px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 16px; white-space: nowrap; }
      .am-chip.pinned { color: var(--dsw-alias-brand-primary); }
      .am-meta-dot { width: 2px; height: 2px; border-radius: 50%; background: currentColor; opacity: 0.7; }
      .am-card-actions { flex: none; display: flex; align-items: center; gap: 1px; margin-top: -3px; margin-right: -4px; }
      .am-card-actions .am-icon-button { width: 30px; height: 30px; }
      .am-card-actions .am-icon-button.pin-active { color: var(--dsw-alias-brand-primary); }
      .am-card-actions .am-icon-button.danger:hover:not(:disabled) { color: var(--dsw-alias-state-error-primary); }
      .am-editor-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
      .am-editor-title { font-size: 13px; font-weight: 600; line-height: 20px; }
      .am-editor-hint { margin: 0 0 9px; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .am-textarea {
        box-sizing: border-box; display: block; width: 100%; min-height: 86px; max-height: 210px; resize: vertical; padding: 9px 10px;
        border: 0.5px solid var(--dsw-alias-border-l4, var(--dsw-alias-border-l2)); border-radius: 9px; outline: none;
        background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 14px; line-height: 21px;
      }
      .am-textarea:focus { border-color: var(--dsw-alias-brand-primary); }
      .am-editor-row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-top: 9px; }
      .am-field { display: inline-flex; align-items: center; gap: 6px; color: var(--dsw-alias-label-secondary); font-size: 12px; }
      .am-select {
        height: 30px; max-width: 170px; padding: 0 24px 0 8px; border: 0.5px solid var(--dsw-alias-border-l3, var(--dsw-alias-border-l2)); border-radius: 8px;
        background-color: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font: inherit; font-size: 12px; outline: none;
      }
      .am-check { width: 15px; height: 15px; margin: 0; accent-color: var(--dsw-alias-brand-primary); cursor: pointer; }
      .am-check-label { display: inline-flex; align-items: center; gap: 6px; font-size: 12px; color: var(--dsw-alias-label-secondary); cursor: pointer; }
      .am-editor-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 10px; }
      .am-editor-count { font-size: 12px; color: var(--dsw-alias-label-secondary); font-variant-numeric: tabular-nums; }
      .am-editor-buttons { display: inline-flex; gap: 6px; margin-left: auto; }
      .am-form-error { margin: 8px 0 0; color: var(--dsw-alias-state-error-primary); font-size: 12px; line-height: 18px; }
      .am-confirm { margin-top: 8px; padding: 8px 10px; border-radius: 9px; background: var(--dsw-alias-bg-layer-2); display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
      .am-confirm-text { flex: 1 1 160px; min-width: 0; }
      .am-confirm-title { display: block; font-size: 12px; line-height: 18px; font-weight: 600; color: var(--dsw-alias-label-primary); }
      .am-confirm-desc { display: block; font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .am-confirm-actions { display: inline-flex; gap: 6px; margin-left: auto; }
      .am-footer { flex: none; display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 24px; border-top: 0.5px solid var(--dsw-alias-border-l1); font-size: 12px; line-height: 18px; color: var(--dsw-alias-label-secondary); }
      .am-footer-left { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
      .am-footer-hint { flex: 0 1 50%; min-width: 0; text-align: right; }
      .am-footer-notice { display: inline-flex; align-items: center; gap: 5px; color: var(--dsw-alias-label-primary); font-size: 12px; }
      .am-notice-check { color: var(--dsw-alias-state-success-primary); }
      .am-capacity { color: var(--dsw-alias-label-primary); font-weight: 500; }
      .am-search-clear svg { pointer-events: none; }
      @media (max-width: 560px) {
        .am-overlay { padding: 12px; }
        .am-dialog { height: min(720px, calc(100vh - 24px)); border-radius: 14px; }
        .am-header { padding: 16px 16px 10px; }
        .am-status { margin: 0 16px; }
        .am-toolbar { padding: 12px 16px 8px; }
        .am-tabs { padding: 0 16px 8px; }
        .am-content { padding: 0 16px 12px; }
        .am-banner { margin: 0 16px 8px; }
        .am-footer { padding: 9px 16px; }
        .am-footer-hint { display: none; }
        .am-card { padding: 11px 10px 10px 12px; }
        .am-card-actions { gap: 0; }
        .am-card-actions .am-icon-button { width: 28px; height: 28px; }
      }
    `

    function AutoMemoryAction(props) {
      const { wide = true, t } = props
      const [open, setOpen] = useState(false)
      const [state, setState] = useState(null)
      const [loading, setLoading] = useState(false)
      const [loadError, setLoadError] = useState(null)
      const [query, setQuery] = useState('')
      const [category, setCategory] = useState('all')
      const [draft, setDraft] = useState(null)
      const [formError, setFormError] = useState(null)
      const [saving, setSaving] = useState(false)
      const [deleteId, setDeleteId] = useState(null)
      const [busyId, setBusyId] = useState(null)
      const [togglingAuto, setTogglingAuto] = useState(false)
      const [noticeKey, setNoticeKey] = useState(null)
      const triggerRef = useRef(null)
      const dialogRef = useRef(null)
      const searchRef = useRef(null)
      const textareaRef = useRef(null)
      const previousFocusRef = useRef(null)
      const wasOpenRef = useRef(false)
      const mutationSeq = useRef(0)
      const refreshSeq = useRef(0)
      const escapeRef = useRef(() => {})
      const confirmFocusRef = useRef(null)
      const lastDeleteTriggerRef = useRef(null)

      const applyPayload = useCallback((payload) => {
        setState(stateFromPayload(payload))
      }, [])

      const refresh = useCallback(async (signal) => {
        const startedMutation = mutationSeq.current
        const startedRefresh = ++refreshSeq.current
        try {
          const payload = await apiGet('/state', signal)
          if (signal && signal.aborted) return
          if (mutationSeq.current === startedMutation && refreshSeq.current === startedRefresh) {
            setState(stateFromPayload(payload))
            setLoadError(null)
          }
        } catch (error) {
          if (signal && signal.aborted) return
          if (mutationSeq.current === startedMutation && refreshSeq.current === startedRefresh) {
            setLoadError(error)
          }
        } finally {
          if (!signal || !signal.aborted) setLoading(false)
        }
      }, [])

      const refreshRef = useRef(refresh)
      refreshRef.current = refresh

      useEffect(() => {
        const controller = new AbortController()
        if (open) setLoading(true)
        void refreshRef.current(controller.signal)
        const timer = setInterval(() => {
          if (document.visibilityState !== 'hidden') void refreshRef.current(controller.signal)
        }, open ? 4000 : 15000)
        return () => {
          controller.abort()
          clearInterval(timer)
        }
      }, [open])

      useEffect(() => {
        if (noticeKey === null) return undefined
        const timer = setTimeout(() => setNoticeKey(null), 2800)
        return () => clearTimeout(timer)
      }, [noticeKey])

      const closePanel = useCallback(() => {
        setOpen(false)
        setDraft(null)
        setDeleteId(null)
        setFormError(null)
        setLoadError(null)
        setNoticeKey(null)
        setQuery('')
        setCategory('all')
      }, [])

      function draftIsDirty() {
        if (draft === null) return false
        if (draft.id === undefined) {
          return draft.content.trim().length > 0 || draft.pinned === true || draft.category !== 'other'
        }
        const original = memories.find((memory) => memory.id === draft.id)
        if (!original) return true
        return draft.content !== original.content
          || draft.category !== original.category
          || (draft.pinned === true) !== (original.pinned === true)
      }

      function requestClose() {
        if (saving) return
        if (draftIsDirty()) {
          setFormError({ code: 'unsaved', message: '' })
          setTimeout(() => { if (textareaRef.current) textareaRef.current.focus() }, 0)
          return
        }
        closePanel()
      }

      function cancelDelete() {
        setDeleteId(null)
        setTimeout(() => {
          const trigger = lastDeleteTriggerRef.current
          if (trigger && typeof trigger.focus === 'function') trigger.focus()
        }, 0)
      }

      function escapeCurrentLayer() {
        if (deleteId !== null) {
          cancelDelete()
          return
        }
        if (draft !== null) {
          if (!saving) {
            setDraft(null)
            setFormError(null)
            setTimeout(() => { if (searchRef.current) searchRef.current.focus() }, 0)
          }
          return
        }
        if (query.length > 0) {
          setQuery('')
          return
        }
        requestClose()
      }
      escapeRef.current = escapeCurrentLayer

      useEffect(() => {
        if (open) {
          if (!wasOpenRef.current) {
            wasOpenRef.current = true
            previousFocusRef.current = document.activeElement
          }
          const timer = setTimeout(() => {
            const target = draft ? textareaRef.current : searchRef.current
            if (target && typeof target.focus === 'function') target.focus()
            else if (dialogRef.current && typeof dialogRef.current.focus === 'function') dialogRef.current.focus()
          }, 0)
          return () => clearTimeout(timer)
        }
        if (wasOpenRef.current) {
          wasOpenRef.current = false
          const previous = previousFocusRef.current
          previousFocusRef.current = null
          if (previous && typeof previous.focus === 'function') previous.focus()
          else if (triggerRef.current && typeof triggerRef.current.focus === 'function') triggerRef.current.focus()
        }
        return undefined
      }, [open])

      useEffect(() => {
        if (!open) return undefined
        const onKeyDown = (event) => {
          if (event.isComposing || event.keyCode === 229) return
          if (event.key === 'Escape') {
            if (event.target && event.target.tagName === 'SELECT') return
            event.preventDefault()
            event.stopPropagation()
            escapeRef.current()
            return
          }
          if (event.key !== 'Tab') return
          const dialog = dialogRef.current
          if (!dialog) return
          const focusable = Array.from(dialog.querySelectorAll('button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
            .filter((element) => element.getClientRects().length > 0)
          if (focusable.length === 0) {
            event.preventDefault()
            dialog.focus()
            return
          }
          const first = focusable[0]
          const last = focusable[focusable.length - 1]
          const active = document.activeElement
          if (!dialog.contains(active)) {
            event.preventDefault()
            first.focus()
          } else if (event.shiftKey && active === first) {
            event.preventDefault()
            last.focus()
          } else if (!event.shiftKey && active === last) {
            event.preventDefault()
            first.focus()
          }
        }
        document.addEventListener('keydown', onKeyDown, true)
        return () => document.removeEventListener('keydown', onKeyDown, true)
      }, [open])

      useEffect(() => {
        if (deleteId === null) return undefined
        const timer = setTimeout(() => {
          if (confirmFocusRef.current && typeof confirmFocusRef.current.focus === 'function') {
            confirmFocusRef.current.focus()
          }
        }, 0)
        return () => clearTimeout(timer)
      }, [deleteId])

      function startAdd() {
        if (!state || saving) return
        if (state.stats.unlimited !== true && state.stats.capacity > 0 && state.memories.length >= state.stats.capacity) return
        if (draft !== null && draft.id === undefined) {
          setTimeout(() => { if (textareaRef.current) textareaRef.current.focus() }, 0)
          return
        }
        if (draft !== null && draftIsDirty()) {
          setFormError({ code: 'unsaved', message: '' })
          setTimeout(() => { if (textareaRef.current) textareaRef.current.focus() }, 0)
          return
        }
        setDraft({ id: undefined, content: '', category: 'other', pinned: false })
        setFormError(null)
        setDeleteId(null)
        setNoticeKey(null)
        setTimeout(() => {
          if (textareaRef.current) {
            textareaRef.current.focus()
            if (dialogRef.current && typeof dialogRef.current.scrollTo === 'function') dialogRef.current.scrollTo({ top: 0 })
          }
        }, 0)
      }

      function startEdit(memory) {
        if (saving) return
        if (draft !== null && draft.id === memory.id) {
          setTimeout(() => { if (textareaRef.current) textareaRef.current.focus() }, 0)
          return
        }
        if (draft !== null && draftIsDirty()) {
          setFormError({ code: 'unsaved', message: '' })
          setTimeout(() => { if (textareaRef.current) textareaRef.current.focus() }, 0)
          return
        }
        setDraft({ id: memory.id, content: memory.content, category: memory.category, pinned: memory.pinned === true })
        setFormError(null)
        setDeleteId(null)
        setNoticeKey(null)
        setTimeout(() => {
          if (textareaRef.current) {
            textareaRef.current.focus()
            const length = textareaRef.current.value.length
            try { textareaRef.current.setSelectionRange(length, length) } catch {}
          }
        }, 0)
      }

      function cancelEdit() {
        if (saving) return
        setDraft(null)
        setFormError(null)
        setTimeout(() => { if (searchRef.current) searchRef.current.focus() }, 0)
      }

      async function saveDraft() {
        if (!draft || saving) return
        const maxChars = state && state.config ? state.config.maxContentChars : 500
        const content = draft.content.trim()
        if (content.length === 0) {
          setFormError({ code: 'invalid_content', message: 'empty' })
          if (textareaRef.current) textareaRef.current.focus()
          return
        }
        if (content.length > maxChars) {
          setFormError({ code: 'too_long', message: '' })
          return
        }
        setSaving(true)
        setFormError(null)
        mutationSeq.current++
        try {
          const body = { content, category: draft.category, pinned: draft.pinned === true }
          const payload = draft.id
            ? await apiPost('/update', { id: draft.id, ...body })
            : await apiPost('/create', body)
          applyPayload(payload)
          setDraft(null)
          if (!draft.id) {
            setQuery('')
            setCategory('all')
          }
          setNoticeKey(draft.id ? 'notice.updated' : 'notice.added')
          setTimeout(() => { if (searchRef.current) searchRef.current.focus() }, 0)
        } catch (error) {
          setFormError(error)
        } finally {
          setSaving(false)
        }
      }

      async function togglePin(memory) {
        if (busyId !== null || saving) return
        setBusyId(memory.id)
        setLoadError(null)
        mutationSeq.current++
        try {
          const payload = await apiPost('/update', { id: memory.id, pinned: !memory.pinned })
          applyPayload(payload)
          setNoticeKey(memory.pinned ? 'notice.unpinned' : 'notice.pinned')
        } catch (error) {
          setLoadError(error)
        } finally {
          setBusyId(null)
        }
      }

      async function confirmDelete(memory) {
        if (busyId !== null || saving) return
        setBusyId(memory.id)
        setLoadError(null)
        mutationSeq.current++
        try {
          const payload = await apiPost('/delete', { id: memory.id })
          applyPayload(payload)
          setDeleteId(null)
          if (draft && draft.id === memory.id) {
            setDraft(null)
            setFormError(null)
          }
          setNoticeKey('notice.deleted')
          setTimeout(() => { if (searchRef.current) searchRef.current.focus() }, 0)
        } catch (error) {
          setLoadError(error)
        } finally {
          setBusyId(null)
        }
      }

      async function toggleAuto() {
        if (togglingAuto || !state) return
        setTogglingAuto(true)
        setLoadError(null)
        mutationSeq.current++
        try {
          const payload = await apiPost('/settings', { enabled: !state.auto.enabled })
          applyPayload(payload)
          setNoticeKey(!state.auto.enabled ? 'notice.autoOn' : 'notice.autoOff')
        } catch (error) {
          setLoadError(error)
        } finally {
          setTogglingAuto(false)
        }
      }

      const memories = state ? state.memories : []
      const capacity = state && state.stats ? state.stats.capacity : 1_000_000
      const isUnlimited = state && state.stats ? state.stats.unlimited === true : true
      const maxContentChars = state && state.config && state.config.maxContentChars ? state.config.maxContentChars : 500
      const ready = state !== null
      const atCapacity = ready && !isUnlimited && capacity > 0 && memories.length >= capacity
      const normalizedQuery = query.trim().toLowerCase()
      const filtered = useMemo(() => {
        return memories.filter((memory) => {
          if (category !== 'all' && memory.category !== category) return false
          if (normalizedQuery.length === 0) return true
          const haystack = [
            memory.content,
            memory.category,
            t('category.' + memory.category),
            t('origin.' + memory.origin),
          ].join(' ').toLowerCase()
          return haystack.includes(normalizedQuery)
        })
      }, [memories, category, normalizedQuery, t])
      const counts = useMemo(() => {
        const result = { all: memories.length }
        for (const id of CATEGORY_IDS) result[id] = 0
        for (const memory of memories) {
          if (result[memory.category] !== undefined) result[memory.category]++
        }
        return result
      }, [memories])

      const hasFilters = normalizedQuery.length > 0 || category !== 'all'
      const run = state && state.auto ? state.auto.lastRun : null
      const autoEnabled = state && state.auto ? state.auto.enabled === true : false
      const autoRunning = state && state.auto ? state.auto.running === true : false
      const autoBusy = togglingAuto || !ready
      const orphanDraft = draft !== null && draft.id !== undefined && !filtered.some((memory) => memory.id === draft.id)
      const showAddEditor = draft !== null && draft.id === undefined
      const showList = ready && filtered.length > 0

      const categoryOptions = CATEGORY_IDS.map((id) => h('option', { key: id, value: id }, t('category.' + id)))

      function renderEditor(isAdd, key) {
        const title = isAdd ? t('editor.addTitle') : t('editor.editTitle')
        const errorText = formError === null ? null
          : formError.code === 'unsaved' ? t('form.unsaved')
            : formError.code === 'too_long' ? t('form.tooLong', { max: maxContentChars })
              : formError.code === 'invalid_content' && formError.message === 'empty' ? t('form.contentRequired')
                : localizeError(formError, t)
        return h('section', { key, className: 'am-card ' + (isAdd ? 'adding' : 'editing'), 'data-memory-editor': isAdd ? 'new' : (draft.id || 'edit') },
          h('div', { className: 'am-card-main' },
            h('div', { className: 'am-editor-top' },
              h('span', { className: 'am-editor-title' }, title),
              h('span', { className: 'am-editor-count' }, t('editor.charCount', { count: draft.content.length, max: maxContentChars })),
            ),
            h('p', { className: 'am-editor-hint' }, t('editor.hint')),
            h('textarea', {
              ref: textareaRef,
              className: 'am-textarea',
              'aria-label': t('editor.contentLabel'),
              placeholder: t('editor.contentPlaceholder'),
              value: draft.content,
              maxLength: maxContentChars,
              rows: 3,
              disabled: saving,
              onChange: (event) => {
                const value = event.target.value
                setDraft((current) => current === null ? current : { ...current, content: value })
                if (formError !== null) setFormError(null)
              },
              onKeyDown: (event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault()
                  void saveDraft()
                }
              },
            }),
            h('div', { className: 'am-editor-row' },
              h('label', { className: 'am-field' },
                h('span', null, t('editor.categoryLabel')),
                h('select', {
                  className: 'am-select',
                  value: draft.category,
                  disabled: saving,
                  'aria-label': t('editor.categoryLabel'),
                  onChange: (event) => {
                    const value = event.target.value
                    setDraft((current) => current === null ? current : { ...current, category: value })
                  },
                }, categoryOptions),
              ),
              h('label', { className: 'am-check-label' },
                h('input', {
                  type: 'checkbox',
                  className: 'am-check',
                  checked: draft.pinned,
                  disabled: saving,
                  onChange: (event) => {
                    const checked = event.target.checked
                    setDraft((current) => current === null ? current : { ...current, pinned: checked })
                  },
                }),
                h('span', null, t('editor.pinLabel')),
              ),
            ),
            errorText !== null && h('div', { className: 'am-form-error', role: 'alert' }, errorText),
            h('div', { className: 'am-editor-footer' },
              h('div', { className: 'am-editor-buttons' },
                h('button', { type: 'button', className: 'am-button ghost small', disabled: saving, onClick: cancelEdit }, t('editor.cancel')),
                h('button', {
                  type: 'button',
                  className: 'am-button primary small',
                  disabled: saving,
                  'data-auto-memory-save': 'true',
                  onClick: () => { void saveDraft() },
                }, saving ? t('editor.saving') : t('editor.save')),
              ),
            ),
          ),
        )
      }

      function renderMemory(memory) {
        if (draft !== null && draft.id === memory.id) return renderEditor(false, 'edit-' + memory.id)
        const isBusy = busyId === memory.id
        const isDeleting = isBusy && deleteId === memory.id
        const snippet = contentSnippet(memory.content)
        return h('article', {
          key: memory.id,
          className: 'am-card',
          'data-memory-id': memory.id,
        },
        h('div', { className: 'am-card-main' },
          h('p', { className: 'am-card-content' }, memory.content),
          h('div', { className: 'am-card-meta' },
            h('span', { className: 'am-chip' }, t('category.' + memory.category)),
            memory.pinned && h('span', { className: 'am-chip pinned' }, t('card.pinned')),
            h('span', { className: 'am-chip' }, t('origin.' + memory.origin)),
            h('span', { className: 'am-meta-dot', 'aria-hidden': true }),
            h('span', null, t('card.updated', { time: formatRelative(memory.updatedAt, t) })),
          ),
          deleteId === memory.id && h('div', {
            className: 'am-confirm',
            'data-auto-memory-confirm': 'true',
            role: 'alertdialog',
            'aria-label': t('card.confirmTitle'),
          },
            h('div', { className: 'am-confirm-text' },
              h('span', { className: 'am-confirm-title' }, t('card.confirmTitle')),
              h('span', { className: 'am-confirm-desc' }, t('card.confirmDescription')),
            ),
            h('div', { className: 'am-confirm-actions' },
              h('button', {
                ref: confirmFocusRef,
                type: 'button',
                className: 'am-button ghost small',
                disabled: isBusy,
                onClick: cancelDelete,
              }, t('card.cancel')),
              h('button', {
                type: 'button',
                className: 'am-button danger small',
                disabled: isBusy || saving,
                'data-auto-memory-confirm-delete': memory.id,
                onClick: () => { void confirmDelete(memory) },
              }, isDeleting ? t('card.deleting') : t('card.confirmDelete')),
            ),
          ),
        ),
        h('div', { className: 'am-card-actions' },
          h('button', {
            type: 'button',
            className: 'am-icon-button' + (memory.pinned ? ' pin-active' : ''),
            'aria-label': (memory.pinned ? t('card.unpin') : t('card.pin')) + ': ' + snippet,
            title: memory.pinned ? t('card.unpin') : t('card.pin'),
            'aria-pressed': memory.pinned,
            disabled: isBusy || saving,
            'data-auto-memory-pin': memory.id,
            onClick: () => { void togglePin(memory) },
          }, isBusy && deleteId !== memory.id ? h('span', { className: 'am-spinner', 'aria-label': t('card.pinBusy') }) : h(PinIcon, { filled: memory.pinned })),
          h('button', {
            type: 'button',
            className: 'am-icon-button',
            'aria-label': t('card.edit') + ': ' + snippet,
            title: t('card.edit'),
            disabled: isBusy || saving,
            'data-auto-memory-edit': memory.id,
            onClick: () => startEdit(memory),
          }, h(EditIcon)),
          h('button', {
            type: 'button',
            className: 'am-icon-button danger',
            'aria-label': t('card.delete') + ': ' + snippet,
            title: t('card.delete'),
            disabled: isBusy || saving,
            'data-auto-memory-delete': memory.id,
            onClick: (event) => {
              if (deleteId === memory.id) {
                cancelDelete()
                return
              }
              if (draft !== null && draftIsDirty() && draft.id !== memory.id) {
                setFormError({ code: 'unsaved', message: '' })
                setTimeout(() => { if (textareaRef.current) textareaRef.current.focus() }, 0)
                return
              }
              lastDeleteTriggerRef.current = event.currentTarget
              setDeleteId(memory.id)
              setDraft((current) => current !== null && current.id === memory.id ? null : current)
            },
          }, h(TrashIcon)),
        ),
        )
      }

      let content = null
      if (!ready && loading) {
        content = h('div', { className: 'am-loading', role: 'status' }, h('span', { className: 'am-spinner', 'aria-hidden': true }), t('loading'))
      } else if (!ready && loadError) {
        content = h('div', { className: 'am-empty', role: 'alert' },
          h('div', { className: 'am-empty-icon' }, h(AlertIcon, { size: 20 })),
          h('p', { className: 'am-empty-title' }, t('error.title')),
          h('p', { className: 'am-empty-description' }, localizeError(loadError, t)),
          h('button', { type: 'button', className: 'am-button outline', onClick: () => { void refreshRef.current() } }, t('error.retry')),
        )
      } else if (ready && memories.length === 0 && !showAddEditor && !orphanDraft) {
        content = h('div', { className: 'am-empty' },
          h('div', { className: 'am-empty-icon' }, h(MemoryGlyph, { size: 24 })),
          h('p', { className: 'am-empty-title' }, t('empty.title')),
          h('p', { className: 'am-empty-description' }, t('empty.description')),
          h('button', { type: 'button', className: 'am-button primary', disabled: atCapacity || saving, onClick: startAdd }, h(PlusIcon, { size: 14 }), t('empty.add')),
        )
      } else if (ready && memories.length > 0 && filtered.length === 0 && !showAddEditor && !orphanDraft) {
        content = h('div', { className: 'am-empty' },
          h('div', { className: 'am-empty-icon' }, h(SearchIcon, { size: 20 })),
          h('p', { className: 'am-empty-title' }, t('filtered.title')),
          h('p', { className: 'am-empty-description' }, t('filtered.description')),
          h('button', {
            type: 'button',
            className: 'am-button outline',
            onClick: () => { setQuery(''); setCategory('all') },
          }, t('filtered.clear')),
        )
      } else if (ready) {
        const children = []
        if (showAddEditor) children.push(renderEditor(true, 'add'))
        if (orphanDraft) children.push(renderEditor(false, 'edit-orphan'))
        if (showList) {
          for (const memory of filtered) children.push(renderMemory(memory))
        } else if (filtered.length === 0 && !showAddEditor && !orphanDraft) {
          children.push(h('div', { className: 'am-empty', key: 'empty-filtered' },
            h('div', { className: 'am-empty-icon' }, h(SearchIcon, { size: 20 })),
            h('p', { className: 'am-empty-title' }, t('filtered.title')),
            h('p', { className: 'am-empty-description' }, t('filtered.description')),
            h('button', {
              type: 'button',
              className: 'am-button outline',
              onClick: () => { setQuery(''); setCategory('all') },
            }, t('filtered.clear')),
          ))
        }
        content = h(React.Fragment, null, children)
      }

      const statusDetail = []
      if (run) {
        const runIsError = run.status === 'error'
        let summary = lastRunSummary(run, t)
        if (runIsError && run.message) summary += t('run.sep') + run.message
        statusDetail.push(h('span', {
          key: 'last-run',
          className: runIsError ? 'am-run-error' : undefined,
          title: run.message || '',
        }, runIsError && h(AlertIcon, { size: 12 }), t('status.lastRun', {
          time: formatRelative(run.at, t),
          summary,
        })))
      } else {
        statusDetail.push(h('span', { key: 'never' }, t('status.never')))
      }
      const modelText = run && run.model
        ? t('status.lastModel', { model: run.model })
        : state && state.model ? t('status.model', { model: state.model }) : t('status.modelFollow')
      statusDetail.push(h('span', { key: 'model' }, modelText))
      if (ready && !autoEnabled) statusDetail.push(h('span', { key: 'off-hint', className: 'am-off-hint' }, t('status.offHint')))

      const dialog = open ? ReactDOM.createPortal(
        h('div', {
          className: 'am-overlay',
          onMouseDown: (event) => {
            if (event.button === 0 && event.target === event.currentTarget) requestClose()
          },
        },
        h('section', {
          ref: dialogRef,
          className: 'am-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'auto-memory-dialog-title',
          tabIndex: -1,
          'data-auto-memory-dialog': 'true',
        },
        h('header', { className: 'am-header' },
          h('div', { className: 'am-header-icon' }, h(MemoryGlyph, { size: 22 })),
          h('div', { className: 'am-header-main' },
            h('h2', { className: 'am-title', id: 'auto-memory-dialog-title' }, t('panel.title')),
            h('p', { className: 'am-subtitle' }, t('panel.subtitle')),
          ),
          h('button', {
            type: 'button',
            className: 'am-icon-button',
            'aria-label': t('panel.close'),
            title: t('panel.close'),
            'data-auto-memory-close': 'true',
            onClick: requestClose,
          }, h(XIcon, { size: 17 })),
        ),
        h('div', { className: 'am-status' },
          h('div', { className: 'am-status-main' },
            h('span', { className: 'am-status-dot ' + (ready ? (autoRunning ? 'busy' : autoEnabled ? 'on' : '') : ''), 'aria-hidden': true }),
            h('span', { className: 'am-status-label' }, t('status.auto')),
            h('span', { className: 'am-status-state' }, !ready ? t('status.unknown') : autoEnabled ? t('status.on') : t('status.off')),
            ready && autoRunning && h('span', { className: 'am-status-running', role: 'status' }, h('span', { className: 'am-spinner', 'aria-hidden': true }), t('status.running')),
          ),
          h('div', { className: 'am-switch-wrap' },
            h('button', {
              type: 'button',
              className: 'am-switch',
              role: 'switch',
              'aria-checked': autoEnabled,
              'aria-label': t('status.toggleLabel'),
              title: autoEnabled ? t('status.toggleOff') : t('status.toggleOn'),
              disabled: autoBusy,
              'data-auto-memory-auto': 'true',
              onClick: () => { void toggleAuto() },
            }, h('span', { className: 'am-switch-thumb', 'aria-hidden': true })),
          ),
          h('div', { className: 'am-status-detail', 'aria-live': 'polite' }, ready ? statusDetail : [h('span', { key: 'unavailable' }, t('status.unavailable'))]),
        ),
        h('div', { className: 'am-toolbar' },
          h('div', { className: 'am-search' },
            h(SearchIcon, { size: 15 }),
            h('input', {
              ref: searchRef,
              className: 'am-input',
              type: 'search',
              value: query,
              placeholder: t('panel.searchPlaceholder'),
              'aria-label': t('panel.searchAria'),
              'data-auto-memory-search': 'true',
              disabled: !ready,
              onChange: (event) => setQuery(event.target.value),
            }),
            query.length > 0 && h('button', {
              type: 'button',
              className: 'am-search-clear',
              'aria-label': t('panel.clearSearch'),
              title: t('panel.clearSearch'),
              onClick: () => setQuery(''),
            }, h(XIcon, { size: 13 })),
          ),
          h('button', {
            type: 'button',
            className: 'am-button primary',
            'data-auto-memory-add': 'true',
            disabled: !ready || saving || atCapacity,
            title: atCapacity ? t('error.capacity') : t('panel.add'),
            onClick: startAdd,
          }, h(PlusIcon, { size: 14 }), t('panel.add')),
        ),
        h('div', { className: 'am-tabs', role: 'group', 'aria-label': t('panel.title') },
          ['all', ...CATEGORY_IDS].map((id) => h('button', {
            key: id,
            type: 'button',
            className: 'am-tab',
            'aria-pressed': category === id,
            'data-auto-memory-tab': id,
            disabled: !ready,
            onClick: () => setCategory(id),
          }, t('category.' + id), h('span', { className: 'am-tab-count' }, counts[id]))),
        ),
        h('div', { className: 'am-content', 'data-auto-memory-content': 'true' }, content),
        ready && loadError !== null && h('div', { className: 'am-banner', role: 'alert' },
          h('span', { className: 'am-banner-icon' }, h(AlertIcon, { size: 14 })),
          h('span', { className: 'am-banner-text' }, localizeError(loadError, t)),
          h('button', { type: 'button', className: 'am-button ghost small', onClick: () => { void refreshRef.current() } }, t('error.retry')),
        ),
        h('footer', { className: 'am-footer' },
          h('div', { className: 'am-footer-left' },
            ready ? h('span', { 'data-auto-memory-count': String(memories.length) }, t('footer.count', { shown: hasFilters ? filtered.length : memories.length, total: memories.length })) : h('span', null, ' '),
            ready ? h('span', null, isUnlimited ? t('footer.unlimited') : t('footer.capacity', { capacity })) : null,
            ready && atCapacity && h('span', { className: 'am-capacity' }, t('footer.atCapacity')),
            noticeKey !== null && h('span', { className: 'am-footer-notice', role: 'status' }, h('span', { className: 'am-notice-check', 'aria-hidden': true }, '✓'), t(noticeKey)),
          ),
          h('div', { className: 'am-footer-hint' }, t('footer.hint')),
        ),
        )), document.body) : null

      const triggerLabel = state ? t('trigger.count', { count: state.stats.total }) : null
      return h(React.Fragment, null,
        h('style', { key: 'am-style' }, CSS),
        h('div', { key: 'am-root', className: 'am-root' },
          h('button', {
            ref: triggerRef,
            type: 'button',
            className: 'am-trigger' + (wide ? '' : ' rail'),
            'aria-label': t('trigger.aria'),
            'aria-haspopup': 'dialog',
            'aria-expanded': open,
            title: t('trigger.aria'),
            'data-auto-memory-trigger': 'true',
            onClick: () => { if (open) requestClose(); else setOpen(true) },
          },
          h('span', { className: 'am-trigger-icon' }, h(MemoryGlyph, { size: wide ? 18 : 20 })),
          wide && h('span', { className: 'am-trigger-label' }, t('trigger.label')),
          wide && triggerLabel !== null && h('span', { className: 'am-trigger-count' }, triggerLabel),
          ),
        ),
        dialog,
      )
    }

    return {
      inject: ['slots', 'locale'],
      apply(ctx) {
        ctx.effect(() => {
          const disposers = [
            ctx.locale.register(NS, 'en', STRINGS.en),
            ctx.locale.register(NS, 'zh', STRINGS.zh),
          ]
          return () => {
            for (const dispose of disposers) {
              try { dispose() } catch {}
            }
          }
        }, 'auto-memory: client dictionaries')
        ctx.slots.inject('sidebar.footer.action', () => ctx.slots.register({
          name: 'sidebar.footer.action',
          id: 'auto-memory',
          order: 5,
          locale: NS,
        }, AutoMemoryAction))
      },
    }
  },
})
