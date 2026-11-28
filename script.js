const DB = 'https://neon-russia-default-rtdb.firebaseio.com/';
let currentUser = JSON.parse(localStorage.getItem('neon_user')) || null;
let db = { users: {}, nodes: {}, subtabs: {}, topics: {}, posts: {}, settings: {} };
let pathStack = ['root'], activeTopicId = null, activeSubtabId = null, targetPid = null;

const ROLES = [
	{ key: 'forum-creator', label: 'Создатель Форума' },
	{ key: 'project-creator', label: 'Создатель Проекта' },
	{ key: 'founder', label: 'Основатель' }, { key: 'co-founder', label: 'Со-основатель' },
	{ key: 'special-admin', label: 'Специальный Администратор' },
	{ key: 'co-special-admin', label: 'Зам. Специального Администратора' },
	{ key: 'project-team', label: 'Команда проекта' }, { key: 'technical-specialist', label: 'Технический специалист' },
	{ key: 'head-admin', label: 'Главный Администратор' }, { key: 'co-head-admin', label: 'Зам. Главного Администратора' },
	{ key: 'administrative-supervisor', label: 'Куратор администрации' }, { key: 'gs-zgs', label: 'ГС/ЗГС' },
	{ key: 'senior-admin', label: 'Старший администратор' }, { key: 'admin', label: 'Администратор' },
	{ key: 'moscow', label: 'Сервер Moscow' },
	{ key: 'senior-moder', label: 'Старший модератор' }, { key: 'moder', label: 'Модератор' },
	{ key: 'junior-moder', label: 'Младший модератор' }, { key: 'pr-manager', label: 'Пиар-менеджер' },
	{ key: 'media-partner', label: 'Медиа-партнер' }, { key: 'player', label: 'Игрок' }
];

const PREFIXES = [
	{ key: '', label: 'Без префикса' }, { key: 'important', label: 'Важно' },
	{ key: 'info', label: 'Информация' }, { key: 'review', label: 'На рассмотрении' },
	{ key: 'approved', label: 'Одобрено' }, { key: 'rejected', label: 'Отказано' }
];

const makeRoleFlags = () => {
	const flags = {};
	ROLES.forEach(r => flags[r.key] = (r.key === 'player'));
	return flags;
};

const getUserRoles = u => {
	if (!u) return [ROLES.at(-1)];
	const active = ROLES.filter(r => u[r.key] === true);
	const staff = active.filter(r => r.key !== 'player');
	return staff.length ? staff : [ROLES.at(-1)];
};
const getUserRole = u => getUserRoles(u).at(0);
const renderRoleBadges = u => getUserRoles(u).map(r => `<div class="role-badge r-${r.key}">${r.label}</div>`).join('');

const safeKey = s => s.toLowerCase().replace(/[.#$\[\]\/]/g, '_');
const getPrefixHtml = key => {
	const p = PREFIXES.find(x => x.key === key);
	return (p && p.key) ? `<span class="topic-prefix pref-${p.key}">${p.label}</span>` : '';
};

const isAdminOrAbove = () => {
	if (!currentUser) return false;
	const myIdx = ROLES.findIndex(r => r.key === getUserRole(currentUser).key);
	const adminIdx = ROLES.findIndex(r => r.key === 'admin');
	return myIdx !== -1 && myIdx <= adminIdx;
};

const isTechOrAbove = () => {
	if (!currentUser) return false;
	const myIdx = ROLES.findIndex(r => r.key === getUserRole(currentUser).key);
	const techIdx = ROLES.findIndex(r => r.key === 'technical-specialist');
	return myIdx !== -1 && myIdx <= techIdx;
};

const isProjectTeamOrAbove = () => {
	if (!currentUser) return false;
	const myIdx = ROLES.findIndex(r => r.key === getUserRole(currentUser).key);
	const gaIdx = ROLES.findIndex(r => r.key === 'head-admin');
	return myIdx !== -1 && myIdx < gaIdx;
};

const canPunishUser = targetUser => {
	if (!isTechOrAbove() || !targetUser || safeKey(targetUser.username) === safeKey(currentUser.username)) return false;
	const myIdx = ROLES.findIndex(r => r.key === getUserRole(currentUser).key);
	const targetIdx = ROLES.findIndex(r => r.key === getUserRole(targetUser).key);
	return myIdx === 0 || targetIdx > myIdx;
};

function parseBB(text) {
	if (!text) return '';
	let html = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
	html = html
		.replace(/\[b\]([\s\S]*?)\[\/b\]/gi, '<strong>$1</strong>')
		.replace(/\[i\]([\s\S]*?)\[\/i\]/gi, '<em>$1</em>')
		.replace(/\[u\]([\s\S]*?)\[\/u\]/gi, '<u>$1</u>')
		.replace(/\[center\]([\s\S]*?)\[\/center\]/gi, '<div style="text-align:center;">$1</div>')
		.replace(/\[color=([#a-zA-Z0-9]+)\]([\s\S]*?)\[\/color\]/gi, '<span style="color:$1;">$2</span>')
		.replace(/\[img\](https?:\/\/[^\s\[]+)\[\/img\]/gi, '<img src="$1" style="max-width:100%;border-radius:8px;margin:8px 0;border:1px solid var(--border-color);" alt="Изображение">')
		.replace(/\[spoiler=(.*?)\]([\s\S]*?)\[\/spoiler\]/gi, '<details style="background:rgba(255,0,85,0.08);border:1px solid var(--border-color);border-radius:6px;padding:8px 12px;margin:6px 0;"><summary style="cursor:pointer;font-weight:700;color:var(--neon-pink);">$1</summary><div style="margin-top:8px;">$2</div></details>')
		.replace(/\[spoiler\]([\s\S]*?)\[\/spoiler\]/gi, '<details style="background:rgba(255,0,85,0.08);border:1px solid var(--border-color);border-radius:6px;padding:8px 12px;margin:6px 0;"><summary style="cursor:pointer;font-weight:700;color:var(--neon-pink);">Спойлер</summary><div style="margin-top:8px;">$1</div></details>');
	return html.replace(/\n/g, '<br>');
}

function insertBB(targetId, openTag, closeTag) {
	const el = document.getElementById(targetId);
	if (!el) return;
	const start = el.selectionStart, end = el.selectionEnd;
	const selected = el.value.substring(start, end) || (openTag.includes('img') ? 'https://' : 'текст');
	el.value = el.value.substring(0, start) + openTag + selected + closeTag + el.value.substring(end);
	el.focus();
	el.selectionStart = start + openTag.length;
	el.selectionEnd = start + openTag.length + selected.length;
}

const bbToolbarHtml = targetId => `
	<div style="display:flex;flex-wrap:wrap;gap:5px;margin-bottom:6px;align-items:center;">
		<button type="button" class="btn btn-login" style="padding:3px 8px;font-size:11px;" onclick="insertBB('${targetId}','[b]','[/b]')"><b>B</b></button>
		<button type="button" class="btn btn-login" style="padding:3px 8px;font-size:11px;" onclick="insertBB('${targetId}','[i]','[/i]')"><i>I</i></button>
		<button type="button" class="btn btn-login" style="padding:3px 8px;font-size:11px;" onclick="insertBB('${targetId}','[u]','[/u]')"><u>U</u></button>
		<button type="button" class="btn btn-login" style="padding:3px 8px;font-size:11px;" onclick="insertBB('${targetId}','[center]','[/center]')">По центру</button>
		<label class="btn btn-login" style="padding:3px 8px;font-size:11px;display:inline-flex;align-items:center;gap:5px;cursor:pointer;margin:0;" title="Выбрать любой цвет">
			🎨 Цвет
			<input type="color" value="#ff2a7a" style="width:16px;height:16px;border:none;background:none;padding:0;cursor:pointer;" onchange="insertBB('${targetId}','[color='+this.value+']','[/color]')">
		</label>
		<button type="button" class="btn btn-login" style="padding:3px 8px;font-size:11px;" onclick="insertBB('${targetId}','[img]','[/img]')">🖼️ Фото</button>
		<button type="button" class="btn btn-login" style="padding:3px 8px;font-size:11px;" onclick="insertBB('${targetId}','[spoiler=Спойлер]','[/spoiler]')">Спойлер</button>
	</div>`;

function getUserStats(username) {
	const u = db.users[safeKey(username)];
	const userPosts = Object.values(db.posts).filter(p => safeKey(p.author) === safeKey(username));
	const msgs = userPosts.length;
	const likes = userPosts.reduce((sum, p) => sum + (p.likes ? Object.keys(p.likes).length : 0), 0);
	const regDate = u?.regDate || 'Недавно';
	return { msgs, likes, regDate };
}

function openProfile(username) {
	const k = safeKey(username), u = db.users[k];
	if (!u) return showToast('Профиль не найден');
	const r = getUserRole(u), st = getUserStats(username);
	document.getElementById('profile-modal-body').innerHTML = `
		<div style="text-align:center;padding-bottom:15px;border-bottom:1px solid var(--border-color);">
			<div class="avatar neon-pink" style="width:64px;height:64px;font-size:26px;margin:0 auto 10px;">${u.username.charAt(0).toUpperCase()}</div>
			<div class="staff-name r-${r.key}" style="font-size:18px;">${u.username}</div>
			<div style="display:flex;flex-direction:column;gap:5px;max-width:220px;margin:8px auto 0;">${renderRoleBadges(u)}</div>
		</div>
		<div style="margin-top:15px;display:flex;flex-direction:column;gap:10px;font-size:13px;">
			<div class="stat-row"><span>Регистрация:</span><strong>${st.regDate}</strong></div>
			<div class="stat-row"><span>Сообщений:</span><strong>${st.msgs}</strong></div>
			<div class="stat-row"><span>Реакций (лайков):</span><strong style="color:var(--neon-pink);">❤️ ${st.likes}</strong></div>
			<div class="stat-row"><span>Предупреждения:</span><strong style="color:#ffab40;">⚠️ ${u.warns || 0}/3</strong></div>
			${u.banned ? `<div style="color:#ff5252;text-align:center;font-weight:700;">🚫 ЗАБАНЕН: ${u.banReason || ''}</div>` : ''}
		</div>`;
	openModal('profile-modal');
}
function openAdminPanel(searchQuery = '') {
	if (!isTechOrAbove()) return showToast('Доступ только от Тех. специалиста!');
	const q = searchQuery.toLowerCase().trim();
	const usersList = Object.values(db.users).filter(u => !q || u.username.toLowerCase().includes(q));
	const violators = Object.values(db.users).filter(u => u.banned || u.muted || (u.warns || 0) > 0);
	const curNotice = db.settings?.announcement || '';

	document.getElementById('admin-panel-body').innerHTML = `
		<div style="margin-bottom:14px;padding-bottom:12px;border-bottom:1px solid var(--border-color);">
			<label class="input-label" style="margin-top:0;">📢 Глобальное объявление на весь форум</label>
			<div style="display:flex;gap:6px;">
				<input type="text" id="adm-notice-input" class="neon-input" value="${curNotice}" placeholder="Например: Открыты заявки на Лидера ФСБ!">
				<button class="btn btn-register" onclick="saveGlobalNotice()">Сохранить</button>
			</div>
		</div>
		<label class="input-label" style="margin-top:0;">🔍 Управление аккаунтами (Бан / Варн / Мут / Удаление)</label>
		<input type="text" class="neon-input" value="${searchQuery}" placeholder="Введите ник игрока..." oninput="openAdminPanel(this.value)" style="margin-bottom:10px;">
		<div style="max-height:230px;overflow-y:auto;display:flex;flex-direction:column;gap:8px;padding-right:4px;">
			${usersList.map(u => {
				const k = safeKey(u.username), r = getUserRole(u), ok = canPunishUser(u);
				const status = u.banned ? '🚫 Бан' : (u.muted ? '🔇 Мут' : `⚠️ ${u.warns || 0}/3`);
				return `<div style="background:#0d0509;border:1px solid var(--border-color);padding:8px 10px;border-radius:6px;display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:6px;">
					<div><strong class="r-${r.key}">${u.username}</strong> <span style="font-size:11px;color:var(--text-muted);">(${status})</span></div>
					${ok ? `<div style="display:flex;gap:4px;flex-wrap:wrap;">
						<button class="btn btn-login" style="padding:2px 6px;font-size:11px;" onclick="adminWarnUser('${k}',1)">+Варн</button>
						${(u.warns || 0) > 0 ? `<button class="btn btn-login" style="padding:2px 6px;font-size:11px;" onclick="adminWarnUser('${k}',-1)">-Варн</button>` : ''}
						<button class="btn btn-login" style="padding:2px 6px;font-size:11px;border-color:#ff9100;color:#ffab40;" onclick="adminToggleMute('${k}')">${u.muted ? 'Размут' : 'Мут'}</button>
						<button class="btn btn-login" style="padding:2px 6px;font-size:11px;border-color:#ff1744;color:#ff5252;" onclick="adminToggleBan('${k}')">${u.banned ? 'Разбан' : 'Бан'}</button>
						<button class="btn btn-login" style="padding:2px 6px;font-size:11px;border-color:#00b0ff;color:#40c4ff;" onclick="adminResetPass('${k}')">🔑</button>
						<button class="btn btn-register" style="padding:2px 7px;font-size:11px;background:#b0003a;" onclick="adminDeleteUser('${k}')">🗑️</button>
					</div>` : `<span style="font-size:11px;color:var(--text-muted);">Недоступно</span>`}
				</div>`;
			}).join('')}
		</div>
		<div style="margin-top:12px;font-size:12px;color:var(--text-muted);">Активных нарушителей в базе: <strong style="color:#fff;">${violators.length}</strong></div>`;
	openModal('admin-panel-modal');
}

async function saveGlobalNotice() {
	if (!isTechOrAbove()) return;
	const text = document.getElementById('adm-notice-input').value.trim();
	if (!db.settings) db.settings = {};
	db.settings.announcement = text;
	renderGlobalNotice();
	await api('settings/announcement', 'PUT', text);
	showToast(text ? '📢 Объявление опубликовано!' : 'Объявление убрано!');
}

function renderGlobalNotice() {
	let bar = document.getElementById('global-notice-bar');
	const text = db.settings?.announcement;
	if (!text) { if (bar) bar.remove(); return; }
	if (!bar) {
		bar = document.createElement('div');
		bar.id = 'global-notice-bar';
		bar.style.cssText = 'background:linear-gradient(90deg,#b0003a,#ff0055,#b0003a);color:#fff;text-align:center;padding:8px 15px;font-size:13px;font-weight:700;border-bottom:1px solid #ff80ab;box-shadow:0 0 15px rgba(255,0,85,0.5);';
		document.querySelector('.header')?.insertAdjacentElement('afterend', bar);
	}
	bar.innerText = '📢 ' + text;
}

async function adminWarnUser(k, delta) {
	const u = db.users[k]; if (!canPunishUser(u)) return;
	const reason = delta > 0 ? (prompt('Причина варна:', 'Нарушение правил форума') || 'Нарушение правил') : '';
	u.warns = Math.max(0, Math.min(3, (u.warns || 0) + delta));
	if (u.warns >= 3) { u.banned = true; u.banReason = '3/3 предупреждений (' + reason + ')'; }
	await api(`users/${k}`, 'PUT', u); openAdminPanel(); refreshUI();
	showToast(u.warns >= 3 ? '🚫 3/3 варна — автобан!' : 'Варны обновлены!');
}

async function adminToggleMute(k) {
	const u = db.users[k]; if (!canPunishUser(u)) return;
	u.muted = !u.muted;
	await api(`users/${k}`, 'PUT', u); openAdminPanel(); refreshUI();
	showToast(u.muted ? '🔇 Выдан мут!' : '🔊 Мут снят!');
}

async function adminToggleBan(k) {
	const u = db.users[k]; if (!canPunishUser(u)) return;
	if (!u.banned) {
		const reason = prompt('Причина бана:', 'Нарушение правил проекта');
		if (reason === null) return;
		u.banned = true; u.banReason = reason || 'Нарушение правил';
	} else { u.banned = false; u.banReason = ''; u.warns = 0; }
	await api(`users/${k}`, 'PUT', u); openAdminPanel(); refreshUI();
	showToast(u.banned ? '🚫 Аккаунт забанен!' : '🔓 Аккаунт разбанен!');
}

async function adminResetPass(k) {
	const u = db.users[k]; if (!canPunishUser(u)) return;
	const p = prompt(`Новый пароль для ${u.username}:`);
	if (!p || !p.trim()) return;
	u.pass = p.trim(); await api(`users/${k}`, 'PUT', u); showToast('🔑 Пароль изменён!');
}

async function adminDeleteUser(k) {
	const u = db.users[k]; if (!canPunishUser(u) || !confirm(`Удалить аккаунт ${u.username} навсегда?`)) return;
	delete db.users[k]; openAdminPanel(); refreshUI();
	await api(`users/${k}`, 'DELETE'); showToast('🗑️ Аккаунт удалён!');
}
const seedNodes = {
	cat_main: { id: 'cat_main', parentId: 'root', title: '⚡ Основной раздел', order: 1 },
	news: { id: 'news', parentId: 'cat_main', title: 'Новости и обновления проекта', desc: 'Актуальная информация и патчи.', icon: '📢', order: 1 },
	rules: { id: 'rules', parentId: 'cat_main', title: 'Правила проекта', desc: 'Общие правила серверов и форума.', icon: '📜', order: 2 },
	cat_srv: { id: 'cat_srv', parentId: 'root', title: '🌐 Игровые серверы', order: 2 },
	s1: { id: 's1', parentId: 'cat_srv', title: 'Сервер №1 | MOSCOW', desc: 'Вкладки первого сервера.', icon: '01', order: 1 },
	s1_gos: { id: 's1_gos', parentId: 's1', title: 'Государственные организации', desc: 'ФСБ, УМВД, ГИБДД, Армия, Правительство.', icon: '🏛️', order: 1 },
	s1_fsb: { id: 's1_fsb', parentId: 's1_gos', title: 'ФСБ', desc: 'Федеральная служба безопасности.', icon: '🛡️', order: 1 },
	s1_opg: { id: 's1_opg', parentId: 's1', title: 'Криминальные организации', desc: 'Арзамасская, Батыревская, Лыткаринская ОПГ.', icon: '🔫', order: 2 },
	s1_jb: { id: 's1_jb', parentId: 's1', title: 'Жалобы', desc: 'Жалобы на игроков, лидеров и администрацию.', icon: '⚖️', order: 3 },
	s2: { id: 's2', parentId: 'cat_srv', title: 'Сервер №2 | Не работает!', desc: 'Вкладки второго сервера.', icon: '02', order: 2 }
};

async function api(path, method = 'GET', body = null) {
	const opts = body !== null ? { method, body: JSON.stringify(body) } : { method };
	return (await fetch(`${DB}/${path}.json`, opts)).json();
}

async function syncCloud() {
	try {
		const data = await api('');
		if (!data || !data.nodes) { await api('nodes', 'PUT', seedNodes); db.nodes = seedNodes; }
		else db.nodes = data.nodes || {};
		db.users = data?.users || {}; db.subtabs = data?.subtabs || {}; db.topics = data?.topics || {}; db.posts = data?.posts || {};
		db.settings = data?.settings || {}; renderGlobalNotice();
		for (let k in db.users) {
			if (typeof db.users[k].founder === 'undefined') {
				db.users[k] = { username: db.users[k].username || k, pass: db.users[k].pass || '1234', ...makeRoleFlags() };
				await api(`users/${k}`, 'PUT', db.users[k]);
			}
		}
		if (currentUser && db.users[safeKey(currentUser.username)]) {
			currentUser = db.users[safeKey(currentUser.username)];
			localStorage.setItem('neon_user', JSON.stringify(currentUser));
		}
		refreshUI();
	} catch (e) { console.error(e); }
}

const getChildren = pid => Object.values(db.nodes).filter(n => n.parentId === pid).sort((a, b) => (a.order || 99) - (b.order || 99));
const getSubtabs = nid => Object.values(db.subtabs).filter(s => s.nodeId === nid).sort((a, b) => (a.created || 0) - (b.created || 0));
const getTopics = nid => Object.values(db.topics).filter(t => t.nodeId === nid).sort((a, b) => b.created - a.created);
const getPosts = tid => Object.values(db.posts).filter(p => p.topicId === tid).sort((a, b) => a.created - b.created);

function countStats(nid) {
	let tList = getTopics(nid), t = tList.length, p = tList.reduce((s, top) => s + getPosts(top.id).length, 0);
	for (let c of getChildren(nid)) { const sub = countStats(c.id); t += sub.t; p += sub.p; }
	return { t, p };
}

function refreshUI() {
	if (document.getElementById('tab-forums').style.display !== 'none') renderExplorer();
	if (document.getElementById('tab-users').style.display !== 'none') renderUsers();
	if (document.getElementById('tab-new').style.display !== 'none') renderNew();
	if (document.getElementById('tab-topic').style.display !== 'none' && activeTopicId) renderPosts();
	if (document.getElementById('tab-subtab').style.display !== 'none' && activeSubtabId) { renderSubtabPosts(); updateSubtabLockUI(); }
	renderStaff();
}

function renderExplorer() {
	const curId = pathStack[pathStack.length - 1], curTitle = curId === 'root' ? 'Главная' : (db.nodes[curId]?.title || 'Вкладка');
	const curNode = db.nodes[curId], isNodeClosed = !!curNode?.closed, admin = isAdminOrAbove();

	document.getElementById('btn-back').style.display = pathStack.length > 1 ? 'inline-block' : 'none';
	document.getElementById('btn-new-subtab').style.display = (pathStack.length > 1 && admin) ? 'inline-block' : 'none';
	document.getElementById('btn-new-topic').style.display = (pathStack.length > 1 && admin) ? 'inline-block' : 'none';
	document.getElementById('breadcrumbs').innerHTML = pathStack.map((id, i) => `<span style="cursor:pointer;color:${i === pathStack.length - 1 ? '#fff' : 'var(--muted)'}" onclick="jumpTo(${i})">${id === 'root' ? 'Главная' : (db.nodes[id]?.title || '')}</span>`).join(' / ');

	if (curId === 'root') {
		document.getElementById('explorer-content').innerHTML = getChildren('root').map(cat => `<section class="category-block"><div class="category-header" style="display:flex;justify-content:space-between;align-items:center;"><h2>${cat.title}</h2>${admin ? `<button class="btn btn-login" style="padding:4px 10px;font-size:11px;" onclick="openSubModal('${cat.id}')">+ Вкладка</button>` : ''}</div><div class="forum-list">${renderNodes(getChildren(cat.id))}</div></section>`).join('');
		return;
	}

	const subs = getChildren(curId), subtabs = getSubtabs(curId), tops = getTopics(curId);
	const nodeControls = admin ? `<div style="display:flex;gap:8px;"><button class="btn btn-login" style="padding:4px 10px;font-size:11px;" onclick="openSubModal('${curId}')">+ Вкладка</button><button class="btn btn-login" style="padding:4px 10px;font-size:11px;" onclick="toggleNodeLock('${curId}')">${isNodeClosed ? '🔓 Открыть раздел' : '🔒 Закрыть раздел'}</button><button class="btn btn-login" style="padding:4px 10px;font-size:11px;border-color:#ff1e6e;color:#ff1e6e;" onclick="deleteNode('${curId}')">🗑️ Удалить</button></div>` : '';

	let html = `<section class="category-block"><div class="category-header" style="display:flex;justify-content:space-between;align-items:center;"><h2>${isNodeClosed ? '🔒 ' : ''}📁 ${curTitle}</h2>${nodeControls}</div>${subs.length ? `<div class="forum-list">${renderNodes(subs)}</div>` : ''}</section>`;
	if (subtabs.length) html += `<section class="category-block"><div class="category-header"><h2>📄 Подвкладки (информация)</h2></div><div class="forum-list">${subtabs.map(st => `<div class="forum-item" onclick="openSubtab('${st.id}')"><div class="forum-icon ${st.closed ? '' : 'unread'}">${st.closed ? '🔒' : '📄'}</div><div class="forum-info"><span class="forum-title">${st.title}</span><p class="forum-desc">${st.closed ? 'Закрыто для ответов' : 'Нажмите, чтобы открыть'}</p></div><div class="forum-stats"><div><span>${st.closed ? 'Закрыто' : 'Открыто'}</span></div></div><div class="forum-last-post"><span class="last-post-title">Открыть →</span><div class="last-post-meta">${st.author || ''}</div></div></div>`).join('')}</div></section>`;

	html += `<section class="category-block"><div class="category-header"><h2>📁 Темы раздела: ${curTitle}</h2></div><div class="forum-list">${tops.length ? tops.map(t => {
		const ps = getPosts(t.id), firstPost = ps || {}, last = ps[ps.length - 1] || {};
		const authorRole = getUserRole(db.users[safeKey(t.author)]);
		const rawText = (firstPost.text || '').replace(/\[.*?\]/g, '');
		const preview = rawText ? rawText.slice(0, 75) + (rawText.length > 75 ? '...' : '') : 'Нажмите, чтобы открыть тему.';
		const locked = t.closed || isNodeClosed;
		const statusTag = locked ? `<span class="sub-tag">🔒 Закрыто</span>` : `<span class="sub-tag">🟢 Открыто</span>`;
		const authorTag = `<span class="sub-tag">👤 ${t.author} • ${authorRole.label}</span>`;

		return `<div class="forum-item" onclick="openTopic('${t.id}')">
			<div class="forum-icon ${locked ? '' : 'unread'}">${locked ? '🔒' : '📄'}</div>
			<div class="forum-info"><span class="forum-title">${getPrefixHtml(t.prefix)}${t.title}</span><p class="forum-desc">${preview}</p><div class="sub-tags">${authorTag} ${statusTag}</div></div>
			<div class="forum-stats"><div><span>${Math.max(0, ps.length - 1)}</span> ответов</div></div>
			<div class="forum-last-post"><span class="last-post-title">Открыть →</span><div class="last-post-meta">${last.time || 'Создано недавно'}</div></div>
		</div>`;
	}).join('') : `<div class="widget-body" style="color:var(--muted);font-size:13px;">Тем пока нет.</div>`}</div></section>`;

	document.getElementById('explorer-content').innerHTML = html;
}
function renderNodes(list) {
	if (!list.length) return `<div class="widget-body" style="color:var(--muted);font-size:13px;">Пусто.</div>`;
	return list.map(n => {
		const st = countStats(n.id), subs = getChildren(n.id), c = !!n.closed;
		const tags = subs.length ? `<div class="sub-tags">${subs.map(s => `<span class="sub-tag">${s.closed ? '🔒' : '📁'} ${s.title}</span>`).join('')}</div>` : '';
		return `<div class="forum-item" onclick="openNode('${n.id}')"><div class="forum-icon ${c ? '' : (subs.length ? 'unread' : '')}">${c ? '🔒' : (n.icon || '📁')}</div><div class="forum-info"><span class="forum-title">${c ? '🔒 ' : ''}${n.title}</span><p class="forum-desc">${n.desc || 'Вкладка'}</p>${tags}</div><div class="forum-stats"><div><span>${st.t}</span> тем</div><div><span>${st.p}</span> сообщ.</div></div><div class="forum-last-post"><div class="last-post-meta">${c ? 'Закрыто' : (subs.length ? 'Вкладок: ' + subs.length : 'Открыть →')}</div></div></div>`;
	}).join('');
}

const openNode = id => { pathStack.push(id); showTab('forums'); renderExplorer(); };
const jumpTo = i => { pathStack = pathStack.slice(0, i + 1); showTab('forums'); renderExplorer(); };
const goBack = () => { if (pathStack.length > 1) { pathStack.pop(); renderExplorer(); } };
const goHome = () => { pathStack = ['root']; showTab('forums'); renderExplorer(); };
const openSubModal = (pid = null) => { if (!isAdminOrAbove()) return showToast('Только для администрации!'); targetPid = pid || pathStack[pathStack.length - 1]; openModal('sub-modal'); };
const openSubtabModal = () => (!isAdminOrAbove() ? showToast('Только для администрации!') : openModal('subtab-modal'));
const openTopicModal = () => (!isAdminOrAbove() ? showToast('Только для администрации!') : openModal('topic-modal'));

async function toggleNodeLock(nid) {
	if (!isAdminOrAbove() || !db.nodes[nid]) return;
	db.nodes[nid].closed = !db.nodes[nid].closed; renderExplorer();
	await api(`nodes/${nid}`, 'PUT', db.nodes[nid]); showToast(db.nodes[nid].closed ? '🔒 Раздел закрыт!' : '🔓 Раздел открыт!');
}

async function deleteNode(nid) {
	if (!isAdminOrAbove() || !confirm('Удалить этот раздел?')) return;
	delete db.nodes[nid]; goBack(); await api(`nodes/${nid}`, 'DELETE'); showToast('Раздел удалён!');
}

async function handleCreateSub(e) {
	e.preventDefault(); if (!isAdminOrAbove()) return;
	const id = 'n_' + Date.now();
	db.nodes[id] = { id, parentId: targetPid, title: document.getElementById('sub-title').value.trim(), desc: document.getElementById('sub-desc').value.trim(), icon: '📁', closed: false, order: Date.now() };
	closeModal('sub-modal'); e.target.reset(); renderExplorer(); await api(`nodes/${id}`, 'PUT', db.nodes[id]); showToast('Вкладка сохранена!');
}

async function handleCreateSubtab(e) {
	e.preventDefault(); if (!isAdminOrAbove()) return;
	const id = 'st_' + Date.now();
	db.subtabs[id] = { id, nodeId: pathStack[pathStack.length - 1], title: document.getElementById('st-title').value.trim(), text: document.getElementById('st-body').value.trim(), author: currentUser ? currentUser.username : 'Администрация', closed: false, created: Date.now() };
	closeModal('subtab-modal'); e.target.reset(); renderExplorer(); await api(`subtabs/${id}`, 'PUT', db.subtabs[id]); showToast('Подвкладка создана!');
}

async function handleCreateTopic(e) {
	e.preventDefault(); if (!isAdminOrAbove()) return;
	const now = Date.now(), tid = 't_' + now, pid = 'p_' + now, time = 'Сегодня в ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	const prefix = document.getElementById('top-prefix')?.value || '';
	db.topics[tid] = { id: tid, nodeId: pathStack[pathStack.length - 1], title: document.getElementById('top-title').value.trim(), prefix, author: currentUser.username, closed: false, created: now };
	db.posts[pid] = { id: pid, topicId: tid, author: currentUser.username, text: document.getElementById('top-body').value.trim(), likes: {}, time, created: now };
	closeModal('topic-modal'); e.target.reset(); renderExplorer(); await Promise.all([api(`topics/${tid}`, 'PUT', db.topics[tid]), api(`posts/${pid}`, 'PUT', db.posts[pid])]); showToast('Тема создана!');
}

function renderPostHtml(p) {
	const u = db.users[safeKey(p.author)], r = getUserRole(u), st = getUserStats(p.author);
	const likesObj = p.likes || {}, likeCount = Object.keys(likesObj).length;
	const isLiked = currentUser && likesObj[safeKey(currentUser.username)];
	const delBtn = isAdminOrAbove() ? `<button class="btn btn-login" style="padding:2px 8px;font-size:11px;float:right;border-color:#ff1e6e;color:#ff1e6e;" onclick="deletePost('${p.id}')">🗑️ Удалить</button>` : '';

	return `<div class="post-item">
		<div class="post-author">
			<div class="avatar neon-pink clickable-user" onclick="openProfile('${p.author}')">${p.author.charAt(0).toUpperCase()}</div>
			<div class="staff-name r-${r.key} clickable-user" onclick="openProfile('${p.author}')">${p.author}</div>
			${renderRoleBadges(u)}
			<div class="post-stats">
				<div class="post-stat-row"><span>Сообщений:</span><strong>${st.msgs}</strong></div>
				<div class="post-stat-row"><span>Реакций:</span><strong>❤️ ${st.likes}</strong></div>
				<div class="post-stat-row"><span>Рег:</span><strong>${st.regDate}</strong></div>
				<div class="post-stat-row"><span>Преды:</span><strong style="color:#ffab40;">${u?.warns || 0}/3</strong></div>
			</div>
		</div>
		<div class="post-content">
			<div class="post-date">${p.time} ${delBtn}</div>
			<div>${parseBB(p.text)}</div>
			<button class="like-btn ${isLiked ? 'liked' : ''}" onclick="toggleLike('${p.id}')">❤️ Нравится (${likeCount})</button>
		</div>
	</div>`;
}

function openSubtab(id) {
	const st = db.subtabs[id]; if (!st) return; activeSubtabId = id;
	document.getElementById('subtab-breadcrumb').innerText = pathStack.map(x => x === 'root' ? 'Главная' : db.nodes[x]?.title).join(' / ') + ' / ' + st.title;
	document.getElementById('subtab-view-body').innerHTML = parseBB(st.text);
	updateSubtabLockUI(); renderSubtabPosts(); showTab('subtab');
}

function updateSubtabLockUI() {
	const st = db.subtabs[activeSubtabId]; if (!st) return;
	const c = !!st.closed || !!db.nodes[st.nodeId]?.closed;
	const delBtn = isAdminOrAbove() ? `<div style="margin-top:10px;"><button class="btn btn-login" style="padding:5px 12px;font-size:12px;border-color:#ff1e6e;color:#ff1e6e;" onclick="deleteSubtab('${st.id}')">🗑️ Удалить подвкладку</button></div>` : '';
	document.getElementById('subtab-view-title').innerHTML = `${c ? '🔒 ' : ''}${st.title} ${delBtn}`;
	document.getElementById('subtab-reply-section').style.display = c ? 'none' : 'block';
	document.getElementById('subtab-closed-notice').style.display = c ? 'block' : 'none';
	const btn = document.getElementById('btn-toggle-subtab');
	btn.style.display = isAdminOrAbove() ? 'inline-block' : 'none';
	btn.innerText = st.closed ? '🔓 Открыть подвкладку' : '🔒 Закрыть подвкладку';
}

async function deleteSubtab(stid) {
	if (!isAdminOrAbove() || !confirm('Удалить эту подвкладку вместе со всеми ответами?')) return;
	const subPosts = getPosts(stid); delete db.subtabs[stid]; subPosts.forEach(p => delete db.posts[p.id]); closeSubtab();
	await Promise.all([api(`subtabs/${stid}`, 'DELETE'), ...subPosts.map(p => api(`posts/${p.id}`, 'DELETE'))]); showToast('Подвкладка удалена!');
}
async function toggleSubtabLock() {
	const st = db.subtabs[activeSubtabId]; if (!st || !isAdminOrAbove()) return;
	st.closed = !st.closed; updateSubtabLockUI();
	await api(`subtabs/${activeSubtabId}`, 'PUT', st); showToast(st.closed ? 'Закрыто!' : 'Открыто!');
}

function renderSubtabPosts() {
	const l = getPosts(activeSubtabId);
	document.getElementById('subtab-replies-block').style.display = l.length ? 'block' : 'none';
	document.getElementById('subtab-posts-container').innerHTML = l.map(renderPostHtml).join('');
}

async function submitSubtabReply() {
	if (!currentUser) { openModal('login-modal'); return showToast('Войдите в аккаунт'); }
	if (currentUser.banned) return showToast('🚫 Ваш аккаунт заблокирован!');
	if (currentUser.muted) return showToast('🔇 У вас мут на форуме!');
	const st = db.subtabs[activeSubtabId];
	if (st?.closed || db.nodes[st?.nodeId]?.closed) return showToast('Закрыто для ответов!');
	const inp = document.getElementById('subtab-reply-text'); if (!inp.value.trim()) return;
	const now = Date.now(), pid = 'p_' + now, time = 'Сегодня в ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	db.posts[pid] = { id: pid, topicId: activeSubtabId, author: currentUser.username, text: inp.value.trim(), likes: {}, time, created: now };
	inp.value = ''; renderSubtabPosts(); await api(`posts/${pid}`, 'PUT', db.posts[pid]); showToast('Ответ отправлен!');
}

const closeSubtab = () => { activeSubtabId = null; showTab('forums'); renderExplorer(); };

function openTopic(tid) {
	activeTopicId = tid; const top = db.topics[tid]; if (!top) return closeTopic();
	document.getElementById('topic-breadcrumb').innerText = pathStack.map(id => id === 'root' ? 'Главная' : db.nodes[id]?.title).join(' / ') + ' / ' + top.title;
	renderPosts(); showTab('topic');
}

function renderPosts() {
	const top = db.topics[activeTopicId]; if (!top) return;
	const c = !!top.closed || !!db.nodes[top.nodeId]?.closed;
	const adminControls = isAdminOrAbove() ? `
		<div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:10px;align-items:center;">
			<select class="neon-input" style="width:auto;padding:5px 10px;font-size:12px;" onchange="setTopicPrefix('${top.id}', this.value)">
				${PREFIXES.map(p => `<option value="${p.key}" ${(top.prefix || '') === p.key ? 'selected' : ''}>Префикс: ${p.label}</option>`).join('')}
			</select>
			<button class="btn btn-login" style="padding:5px 12px;font-size:12px;" onclick="toggleTopicLock()">${top.closed ? '🔓 Открыть тему' : '🔒 Закрыть тему'}</button>
			<button class="btn btn-login" style="padding:5px 12px;font-size:12px;border-color:#ff1e6e;color:#ff1e6e;" onclick="deleteTopic('${top.id}')">🗑️ Удалить тему</button>
		</div>` : '';
	document.getElementById('topic-view-title').innerHTML = `${getPrefixHtml(top.prefix)}${c ? '🔒 ' : ''}${top.title} ${adminControls}`;
	document.getElementById('topic-posts-container').innerHTML = getPosts(activeTopicId).map(renderPostHtml).join('');
	const replyBox = document.getElementById('reply-text');
	if (replyBox && replyBox.parentElement) replyBox.parentElement.style.display = c ? 'none' : 'block';
}

async function setTopicPrefix(tid, pref) {
	if (!isAdminOrAbove() || !db.topics[tid]) return;
	db.topics[tid].prefix = pref; renderPosts();
	await api(`topics/${tid}`, 'PUT', db.topics[tid]); showToast('Префикс темы обновлён!');
}

async function toggleLike(pid) {
	if (!currentUser) { openModal('login-modal'); return showToast('Войдите, чтобы поставить реакцию'); }
	const p = db.posts[pid]; if (!p) return;
	if (!p.likes) p.likes = {};
	const uk = safeKey(currentUser.username);
	if (p.likes[uk]) delete p.likes[uk]; else p.likes[uk] = true;
	if (activeTopicId) renderPosts(); if (activeSubtabId) renderSubtabPosts();
	await api(`posts/${pid}/likes`, 'PUT', p.likes);
}

async function toggleTopicLock() {
	const top = db.topics[activeTopicId]; if (!top || !isAdminOrAbove()) return;
	top.closed = !top.closed; renderPosts();
	await api(`topics/${activeTopicId}`, 'PUT', top); showToast(top.closed ? '🔒 Тема закрыта!' : '🔓 Тема открыта!');
}

async function deleteTopic(tid) {
	if (!isAdminOrAbove() || !confirm('Удалить эту тему вместе со всеми ответами?')) return;
	const topicPosts = getPosts(tid); delete db.topics[tid]; topicPosts.forEach(p => delete db.posts[p.id]); closeTopic();
	await Promise.all([api(`topics/${tid}`, 'DELETE'), ...topicPosts.map(p => api(`posts/${p.id}`, 'DELETE'))]); showToast('Тема удалена!');
}

async function deletePost(pid) {
	if (!isAdminOrAbove() || !confirm('Удалить это сообщение?')) return;
	delete db.posts[pid]; if (activeTopicId) renderPosts(); if (activeSubtabId) renderSubtabPosts();
	await api(`posts/${pid}`, 'DELETE'); showToast('Сообщение удалено!');
}

async function submitReply() {
	if (!currentUser) { openModal('login-modal'); return showToast('Войдите в аккаунт'); }
	if (currentUser.banned) return showToast('🚫 Ваш аккаунт заблокирован!');
	if (currentUser.muted) return showToast('🔇 У вас мут на форуме!');
	const top = db.topics[activeTopicId];
	if (top?.closed || db.nodes[top?.nodeId]?.closed) return showToast('Закрыто для ответов!');
	const inp = document.getElementById('reply-text'); if (!inp.value.trim()) return;
	const now = Date.now(), pid = 'p_' + now, time = 'Сегодня в ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
	db.posts[pid] = { id: pid, topicId: activeTopicId, author: currentUser.username, text: inp.value.trim(), likes: {}, time, created: now };
	inp.value = ''; renderPosts(); await api(`posts/${pid}`, 'PUT', db.posts[pid]); showToast('Ответ сохранён!');
}

const closeTopic = () => { activeTopicId = null; showTab('forums'); renderExplorer(); };
function showTab(t) {
	['forums', 'subtab', 'new', 'users', 'topic'].forEach(id => document.getElementById('tab-' + id).style.display = (id === t) ? 'block' : 'none');
	document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
	if (document.getElementById('nav-' + t)) document.getElementById('nav-' + t).classList.add('active');
	refreshUI();
}

function renderUsers() {
	const dir = document.getElementById('users-directory'); if (!dir) return;
	const l = Object.values(db.users);
	const myIdx = currentUser ? ROLES.findIndex(r => r.key === getUserRole(currentUser).key) : -1;
	const canManage = isProjectTeamOrAbove();

	dir.innerHTML = l.length ? l.map(u => {
		const roles = getUserRoles(u), topRole = roles[0], targetIdx = ROLES.findIndex(role => role.key === topRole.key);
		const canEdit = canManage && (myIdx === 0 || targetIdx >= myIdx);
		const labelsHtml = roles.map(r => `<span class="r-${r.key}">${r.label}</span>`).join(' <span style="color:var(--text-muted);">•</span> ');
		const manageHtml = canEdit ? `<details style="margin-left:auto;text-align:right;"><summary class="btn btn-login" style="padding:4px 10px;font-size:11px;list-style:none;">⚙️ Роли</summary><div style="display:flex;flex-wrap:wrap;gap:5px;justify-content:flex-end;margin-top:8px;max-width:340px;">${ROLES.filter((role, idx) => role.key !== 'player' && (myIdx === 0 || idx >= myIdx)).map(role => {
			const has = !!u[role.key];
			return `<button type="button" class="btn btn-login" style="padding:3px 8px;font-size:11px;${has ? 'border-color:var(--neon-crimson);background:rgba(255,0,85,0.25);color:#fff;' : 'opacity:0.55;'}" onclick="toggleUserRole('${safeKey(u.username)}','${role.key}')">${has ? '✓ ' : '+ '}${role.label}</button>`;
		}).join('')}</div></details>` : '';

		return `<div class="user-card-row" style="align-items:flex-start;">
			<div class="avatar neon-pink clickable-user" onclick="openProfile('${u.username}')">${u.username.charAt(0).toUpperCase()}</div>
			<div><div class="staff-name r-${topRole.key} clickable-user" onclick="openProfile('${u.username}')">${u.username}</div><div class="staff-role">${labelsHtml}</div></div>
			${manageHtml}
		</div>`;
	}).join('') : `<div style="color:var(--muted);font-size:13px;">Пока нет участников.</div>`;
}

async function toggleUserRole(userKey, roleKey) {
	if (!db.users[userKey] || !isProjectTeamOrAbove()) return;
	db.users[userKey][roleKey] = !db.users[userKey][roleKey];
	const hasStaff = ROLES.some(r => r.key !== 'player' && db.users[userKey][r.key]);
	db.users[userKey].player = !hasStaff;
	await api(`users/${userKey}`, 'PUT', db.users[userKey]); refreshUI(); showToast('Роли обновлены!');
}

function renderStaff() {
	const b = document.querySelector('.sidebar .widget-body'); if (!b) return;
	const gaIndex = ROLES.findIndex(r => r.key === 'head-admin');
	const s = Object.values(db.users)
		.filter(u => { const idx = ROLES.findIndex(r => r.key === getUserRole(u).key); return idx !== -1 && idx < gaIndex; })
		.sort((a, b) => ROLES.findIndex(r => r.key === getUserRole(a).key) - ROLES.findIndex(r => r.key === getUserRole(b).key));
	b.innerHTML = s.length ? s.map(u => {
		const roles = getUserRoles(u), topRole = roles[0];
		const labelsHtml = roles.map(r => `<span class="r-${r.key}">${r.label}</span>`).join(' • ');
		return `<div class="staff-item"><div class="avatar neon-pink clickable-user" onclick="openProfile('${u.username}')">${u.username.charAt(0).toUpperCase()}</div><div><div class="staff-name r-${topRole.key} clickable-user" onclick="openProfile('${u.username}')">${u.username}</div><div class="staff-role">${labelsHtml}</div></div></div>`;
	}).join('') : `<div style="color:var(--muted);font-size:13px;">Список команды пуст</div>`;
}

function renderNew() {
	const l = Object.values(db.topics).sort((a, b) => b.created - a.created);
	document.getElementById('whats-new-list').innerHTML = l.length ? l.map(t => `<div class="forum-item" onclick="openTopic('${t.id}')"><div class="forum-icon unread">🆕</div><div class="forum-info"><span class="forum-title">${getPrefixHtml(t.prefix)}${t.title}</span><p class="forum-desc">Автор: ${t.author} • ${db.nodes[t.nodeId]?.title || ''}</p></div></div>`).join('') : `<div class="widget-body" style="color:var(--muted);font-size:13px;">Тем пока нет.</div>`;
}

const updateAuthUI = () => {
	const admBtn = isTechOrAbove() ? `<button class="btn btn-register" style="background:linear-gradient(90deg,#00838f,#00e5ff);border-color:#84ffff;color:#0d0509;font-weight:800;" onclick="openAdminPanel()">🛡️ Админ панель</button>` : '';
	document.getElementById('auth-area').innerHTML = currentUser
		? `${admBtn}<div class="user-badge clickable-user" onclick="openProfile('${currentUser.username}')"><span class="user-dot"></span><span>${currentUser.username}</span></div><button class="btn btn-login" onclick="logout()">Выйти</button>`
		: `<button class="btn btn-login" onclick="openModal('login-modal')">Вход</button><button class="btn btn-register" onclick="openModal('register-modal')">Регистрация</button>`;
};

async function handleRegister(e) {
	e.preventDefault();
	const u = document.getElementById('reg-username').value.trim(), pass = document.getElementById('reg-pass').value, k = safeKey(u);
	if (db.users[k]) return showToast('Никнейм занят!');
	const regDate = new Date().toLocaleDateString('ru-RU');
	db.users[k] = { username: u, pass, regDate, ...makeRoleFlags() }; currentUser = db.users[k];
	localStorage.setItem('neon_user', JSON.stringify(currentUser));
	await api(`users/${k}`, 'PUT', currentUser); closeModal('register-modal'); updateAuthUI(); refreshUI(); showToast('Аккаунт создан!');
}

async function handleLogin(e) {
	e.preventDefault();
	const u = document.getElementById('login-username').value.trim(), pass = document.getElementById('login-pass').value, found = db.users[safeKey(u)];
	if (!found) return showToast('Аккаунт не найден!');
	if (found.pass && found.pass !== pass) return showToast('Неверный пароль!');
	if (found.banned) return showToast('🚫 Аккаунт заблокирован: ' + (found.banReason || 'Нарушение правил'));
	currentUser = found; localStorage.setItem('neon_user', JSON.stringify(found));
	closeModal('login-modal'); updateAuthUI(); refreshUI(); showToast('Добро пожаловать, ' + found.username + '!');
}
 const logout = () => { localStorage.removeItem('neon_user'); currentUser = null; updateAuthUI(); refreshUI(); };

document.getElementById('modals-container').innerHTML = `
	<div class="modal-overlay" id="register-modal"><div class="modal-box"><div class="modal-header"><h3>Регистрация</h3><button class="modal-close" onclick="closeModal('register-modal')">×</button></div><form onsubmit="handleRegister(event)"><label class="input-label">Никнейм</label><input type="text" id="reg-username" class="neon-input" required><label class="input-label">Пароль</label><input type="password" id="reg-pass" class="neon-input" required><button type="submit" class="btn btn-register full-width">Создать аккаунт</button></form></div></div>
	<div class="modal-overlay" id="login-modal"><div class="modal-box"><div class="modal-header"><h3>Вход</h3><button class="modal-close" onclick="closeModal('login-modal')">×</button></div><form onsubmit="handleLogin(event)"><label class="input-label">Никнейм</label><input type="text" id="login-username" class="neon-input" required><label class="input-label">Пароль</label><input type="password" id="login-pass" class="neon-input" required><button type="submit" class="btn btn-register full-width">Войти</button></form></div></div>
	<div class="modal-overlay" id="sub-modal"><div class="modal-box"><div class="modal-header"><h3>Новая вкладка</h3><button class="modal-close" onclick="closeModal('sub-modal')">×</button></div><form onsubmit="handleCreateSub(event)"><label class="input-label">Название</label><input type="text" id="sub-title" class="neon-input" required><label class="input-label">Описание</label><input type="text" id="sub-desc" class="neon-input"><button type="submit" class="btn btn-register full-width">Создать</button></form></div></div>
	<div class="modal-overlay" id="subtab-modal"><div class="modal-box"><div class="modal-header"><h3>Новая подвкладка</h3><button class="modal-close" onclick="closeModal('subtab-modal')">×</button></div><form onsubmit="handleCreateSubtab(event)"><label class="input-label">Название</label><input type="text" id="st-title" class="neon-input" required><label class="input-label">Текст</label>${bbToolbarHtml('st-body')}<textarea id="st-body" class="neon-input" rows="5" required></textarea><button type="submit" class="btn btn-register full-width">Сохранить</button></form></div></div>
	<div class="modal-overlay" id="topic-modal"><div class="modal-box"><div class="modal-header"><h3>Новая тема</h3><button class="modal-close" onclick="closeModal('topic-modal')">×</button></div><form onsubmit="handleCreateTopic(event)"><label class="input-label">Префикс темы</label><select id="top-prefix" class="neon-input">${PREFIXES.map(p => `<option value="${p.key}">${p.label}</option>`).join('')}</select><label class="input-label">Заголовок</label><input type="text" id="top-title" class="neon-input" required><label class="input-label">Сообщение</label>${bbToolbarHtml('top-body')}<textarea id="top-body" class="neon-input" rows="4" required></textarea><button type="submit" class="btn btn-register full-width">Опубликовать</button></form></div></div>
	<div class="modal-overlay" id="profile-modal"><div class="modal-box"><div class="modal-header"><h3>Профиль игрока</h3><button class="modal-close" onclick="closeModal('profile-modal')">×</button></div><div id="profile-modal-body"></div></div></div>
	<div class="modal-overlay" id="admin-panel-modal"><div class="modal-box" style="max-width:560px;"><div class="modal-header"><h3>🛡️ Админ-панель проекта</h3><button class="modal-close" onclick="closeModal('admin-panel-modal')">×</button></div><div id="admin-panel-body"></div></div></div>
`;

const openModal = id => document.getElementById(id).style.display = 'flex';
const closeModal = id => document.getElementById(id).style.display = 'none';
const showToast = msg => { const t = document.getElementById('toast'); t.innerText = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 3000); };

['reply-text', 'subtab-reply-text'].forEach(id => {
	const el = document.getElementById(id);
	if (el) el.insertAdjacentHTML('beforebegin', bbToolbarHtml(id));
});

updateAuthUI();
syncCloud();
setInterval(syncCloud, 3000);
