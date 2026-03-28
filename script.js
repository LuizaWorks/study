/**
 * STUDYRECALL PRO — script.js (VERSÃO CORRIGIDA COMPLETA)
 *
 * Correções:
 * - Nome do usuário aparece em todos os lugares corretamente
 * - Navegação e views 100% funcionando
 * - Carregamento após login correto
 * - Todas as abas renderizando
 * - Agenda com campos completos (assuntos, obs)
 * - Notificações in-app e por e-mail (EmailJS)
 * - PWA integrado
 *
 * Estrutura Firestore MANTIDA:
 *   users/{uid}/profile/data
 *   users/{uid}/stats/data
 *   users/{uid}/settings/data
 *   users/{uid}/disciplines  (coleção)
 *   users/{uid}/flashcards   (coleção)
 *   users/{uid}/quizzes      (coleção)
 *   users/{uid}/notes        (coleção)
 *   users/{uid}/tasks        (coleção)
 *   users/{uid}/pomodoro_sessions (coleção)
 *   users/{uid}/history      (coleção — doc por dia YYYY-MM-DD)
 */

"use strict";

/* =========================================================
   EMAILJS CONFIG
   Para ativar envio de e-mails:
   1. Crie conta grátis em https://www.emailjs.com
   2. Crie um Email Service (ex: Gmail)
   3. Crie um Email Template com as variáveis:
      {{to_email}}, {{to_name}}, {{subject}}, {{message}}
   4. Preencha as 3 constantes abaixo
   ========================================================= */
const EMAILJS_SERVICE_ID  = "SEU_SERVICE_ID";
const EMAILJS_TEMPLATE_ID = "SEU_TEMPLATE_ID";
const EMAILJS_PUBLIC_KEY  = "SUA_PUBLIC_KEY";

/* =========================================================
   ESTADO GLOBAL
   ========================================================= */
const State = {
  user: null,
  profile: {},
  settings: { theme:'dark', accent:'purple', sounds:true, tts:false, push:false },
  disciplines: [],
  flashcards: [],
  quizzes: [],
  notes: [],
  tasks: [],
  pomSessions: [],
  stats: { hits:0, misses:0, studyMinutes:0, streak:0, lastStudyDate:'', pomCount:0, achievements:[] },
  history: {},
  session: { mode:'', cards:[], cur:0, hits:0, misses:0, startTime:null, flipped:false, locked:false },
  pomo: { mode:'focus', running:false, interval:null, totalSec:1500, remainSec:1500,
          times:{ focus:25, short:5, long:15 } },
  charts: {},
  agendaFilter: 'all',
  histPeriod: 7,
};

/* =========================================================
   AGUARDA FIREBASE
   ========================================================= */
function waitForFB(cb) {
  if (window._fb) { cb(); return; }
  const t = setInterval(() => { if (window._fb) { clearInterval(t); cb(); } }, 80);
}

/* =========================================================
   APP
   ========================================================= */
const App = {

  /* ---------------------------------------------------------
     INIT
     --------------------------------------------------------- */
  init() {
    // Aplica tema salvo localmente para evitar flash
    const savedTheme  = localStorage.getItem('sr_theme')  || 'dark';
    const savedAccent = localStorage.getItem('sr_accent') || 'purple';
    document.body.classList.toggle('light', savedTheme === 'light');
    document.body.setAttribute('data-accent', savedAccent);

    // Carrega EmailJS se configurado
    if (EMAILJS_PUBLIC_KEY !== "SUA_PUBLIC_KEY") {
      const s = document.createElement('script');
      s.src = "https://cdn.jsdelivr.net/npm/@emailjs/browser@3/dist/email.min.js";
      s.onload = () => emailjs.init(EMAILJS_PUBLIC_KEY);
      document.head.appendChild(s);
    }

    waitForFB(() => {
      const { onAuthStateChanged, auth } = window._fb;
      onAuthStateChanged(auth, async (user) => {
        if (user) {
          State.user = user;
          try { await App.loadAll(); } catch(e) { console.warn('loadAll error:', e); }
          App._showApp();
        } else {
          State.user = null;
          App._showAuth();
        }
      });
    });
  },

  /* ---------------------------------------------------------
     TELAS AUTH / APP
     --------------------------------------------------------- */
  _showAuth() {
    document.getElementById('auth-screen').classList.remove('hidden');
    document.getElementById('app-screen').classList.add('hidden');
    App.showPanel('login');
  },

  _showApp() {
    document.getElementById('auth-screen').classList.add('hidden');
    document.getElementById('app-screen').classList.remove('hidden');
    App._updateUserUI();
    App.applySettings();
    App.nav('dashboard');
    setTimeout(() => App.checkNotifications(), 1200);
  },

  /* ---------------------------------------------------------
     AUTH
     --------------------------------------------------------- */
  showPanel(p) {
    document.querySelectorAll('.auth-panel').forEach(el => el.classList.add('hidden'));
    document.getElementById('panel-' + p).classList.remove('hidden');
    ['login-error','reg-error','forgot-error','forgot-ok'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.classList.add('hidden');
    });
  },

  async login() {
    const email = (document.getElementById('login-email').value || '').trim();
    const pass  = document.getElementById('login-pass').value || '';
    const errEl = document.getElementById('login-error');
    errEl.classList.add('hidden');
    if (!email || !pass) { errEl.textContent='Preencha e-mail e senha.'; errEl.classList.remove('hidden'); return; }
    try {
      await window._fb.signInWithEmailAndPassword(window._fb.auth, email, pass);
    } catch(e) { errEl.textContent = App._authErr(e.code); errEl.classList.remove('hidden'); }
  },

  async register() {
    const name  = (document.getElementById('reg-name').value  || '').trim();
    const email = (document.getElementById('reg-email').value || '').trim();
    const pass  = document.getElementById('reg-pass').value   || '';
    const errEl = document.getElementById('reg-error');
    errEl.classList.add('hidden');
    if (!name)  { errEl.textContent='Digite seu nome.';   errEl.classList.remove('hidden'); return; }
    if (!email) { errEl.textContent='Digite seu e-mail.'; errEl.classList.remove('hidden'); return; }
    if (!pass)  { errEl.textContent='Digite uma senha.';  errEl.classList.remove('hidden'); return; }
    try {
      const { createUserWithEmailAndPassword, updateProfile, auth, db, doc, setDoc, serverTimestamp } = window._fb;
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      await updateProfile(cred.user, { displayName: name });
      const uid = cred.user.uid;
      await setDoc(doc(db,'users',uid,'profile','data'),
        { name, email, course:'', semester:'', createdAt:serverTimestamp() });
      await setDoc(doc(db,'users',uid,'stats','data'),
        { hits:0, misses:0, studyMinutes:0, streak:0, lastStudyDate:'', pomCount:0, achievements:[] });
      await setDoc(doc(db,'users',uid,'settings','data'),
        { theme:'dark', accent:'purple', sounds:true, tts:false, push:false });
    } catch(e) { errEl.textContent = App._authErr(e.code); errEl.classList.remove('hidden'); }
  },

  async forgotPassword() {
    const email = (document.getElementById('forgot-email').value || '').trim();
    const errEl = document.getElementById('forgot-error');
    const okEl  = document.getElementById('forgot-ok');
    errEl.classList.add('hidden'); okEl.classList.add('hidden');
    if (!email) { errEl.textContent='Digite seu e-mail.'; errEl.classList.remove('hidden'); return; }
    try {
      await window._fb.sendPasswordResetEmail(window._fb.auth, email);
      okEl.classList.remove('hidden');
    } catch(e) { errEl.textContent = App._authErr(e.code); errEl.classList.remove('hidden'); }
  },

  async logout() {
    App._stopPomo();
    try { await window._fb.signOut(window._fb.auth); } catch(e) {}
  },

  _authErr(code) {
    const m = {
      'auth/user-not-found':       'Usuário não encontrado.',
      'auth/wrong-password':       'Senha incorreta.',
      'auth/invalid-credential':   'E-mail ou senha incorretos.',
      'auth/email-already-in-use': 'Este e-mail já está em uso.',
      'auth/invalid-email':        'E-mail inválido.',
      'auth/weak-password':        'Senha fraca (mínimo 6 caracteres).',
      'auth/too-many-requests':    'Muitas tentativas. Aguarde.',
      'auth/network-request-failed':'Erro de rede.',
    };
    return m[code] || 'Erro: ' + code;
  },

  /* ---------------------------------------------------------
     LOAD ALL DATA
     --------------------------------------------------------- */
  async loadAll() {
    await Promise.all([
      App._loadProfile(),
      App._loadSettings(),
      App._loadStats(),
      App._loadColl('disciplines'),
      App._loadColl('flashcards'),
      App._loadColl('quizzes'),
      App._loadColl('notes'),
      App._loadColl('tasks'),
      App._loadColl('pomodoro_sessions', 'pomSessions'),
      App._loadHistory(),
    ]);
  },

  async _loadProfile() {
    const { db, doc, getDoc } = window._fb;
    try {
      const snap = await getDoc(doc(db,'users',State.user.uid,'profile','data'));
      State.profile = snap.exists() ? snap.data() : {};
    } catch(e) { State.profile = {}; }
    if (!State.profile.name) State.profile.name = State.user.displayName || 'Usuário';
    if (!State.profile.email) State.profile.email = State.user.email || '';
  },

  async _loadSettings() {
    const { db, doc, getDoc } = window._fb;
    try {
      const snap = await getDoc(doc(db,'users',State.user.uid,'settings','data'));
      if (snap.exists()) State.settings = { ...State.settings, ...snap.data() };
    } catch(e) {}
  },

  async _loadStats() {
    const { db, doc, getDoc } = window._fb;
    try {
      const snap = await getDoc(doc(db,'users',State.user.uid,'stats','data'));
      if (snap.exists()) State.stats = { ...State.stats, ...snap.data() };
    } catch(e) {}
  },

  async _loadColl(collName, stateKey) {
    const { db, collection, getDocs } = window._fb;
    const key = stateKey || collName;
    try {
      const snap = await getDocs(collection(db,'users',State.user.uid,collName));
      State[key] = snap.docs.map(d => ({ id:d.id, ...d.data() }));
    } catch(e) { State[key] = []; }
  },

  async _loadHistory() {
    const { db, collection, getDocs } = window._fb;
    try {
      const snap = await getDocs(collection(db,'users',State.user.uid,'history'));
      State.history = {};
      snap.docs.forEach(d => { State.history[d.id] = d.data(); });
    } catch(e) { State.history = {}; }
  },

  async _saveStats() {
    const { db, doc, setDoc } = window._fb;
    try { await setDoc(doc(db,'users',State.user.uid,'stats','data'), State.stats); } catch(e) {}
  },

  async _saveSettings() {
    const { db, doc, setDoc } = window._fb;
    try { await setDoc(doc(db,'users',State.user.uid,'settings','data'), State.settings); } catch(e) {}
  },

  async _recordHistory(hits, misses, minutes) {
    const today = App._today();
    if (!State.history[today]) State.history[today] = { hits:0, misses:0, minutes:0 };
    State.history[today].hits    += hits;
    State.history[today].misses  += misses;
    State.history[today].minutes += minutes;
    const { db, doc, setDoc } = window._fb;
    try { await setDoc(doc(db,'users',State.user.uid,'history',today), State.history[today]); } catch(e) {}
  },

  /* ---------------------------------------------------------
     NAVEGAÇÃO
     --------------------------------------------------------- */
  nav(view) {
    // Esconde tudo
    document.querySelectorAll('.view').forEach(v => {
      v.classList.remove('active');
      v.classList.add('hidden');
    });
    // Mostra alvo
    const el = document.getElementById('view-' + view);
    if (el) { el.classList.remove('hidden'); el.classList.add('active'); }

    // Nav ativo
    document.querySelectorAll('.nav-item').forEach(n =>
      n.classList.toggle('active', n.getAttribute('data-view') === view));

    // Título
    const TITLES = { dashboard:'Dashboard', study:'Estudar', content:'Conteúdo',
      pomodoro:'Pomodoro', agenda:'Agenda', goals:'Metas',
      history:'Histórico', profile:'Perfil', settings:'Configurações' };
    App._setEl('topbar-title', TITLES[view] || '');

    App._closeSidebar();

    // Render
    if (view === 'dashboard') { App._renderDashboard(); App._updateXPUI(); }
    if (view === 'study')     { App._resetStudyView(); App._updateStudyCounters(); App._updateDiscSelects(); }
    if (view === 'content')   { App._renderDisciplines(); App._renderFlashcards(); App._renderQuizzes(); App._renderNotes(); App._updateDiscSelects(); }
    if (view === 'pomodoro')  { App._renderPomoHistory(); App._updatePomoCount(); }
    if (view === 'agenda')    { App._renderAgenda(); App._updateDiscSelects(); }
    if (view === 'goals')     { App._updateGoalsProgress(); App._checkAchievements(); App._updateXPUI(); }
    if (view === 'history')   { App._renderHistory(); }
    if (view === 'profile')   { App._renderProfile(); }
    if (view === 'settings')  { App.applySettings(); }
  },

  /* ---------------------------------------------------------
     SIDEBAR
     --------------------------------------------------------- */
  toggleSidebar() {
    document.getElementById('sidebar')?.classList.toggle('open');
    document.getElementById('sidebar-overlay')?.classList.toggle('show');
  },
  closeSidebar()  { App._closeSidebar(); },
  _closeSidebar() {
    document.getElementById('sidebar')?.classList.remove('open');
    document.getElementById('sidebar-overlay')?.classList.remove('show');
  },

  /* ---------------------------------------------------------
     USER UI
     --------------------------------------------------------- */
  _updateUserUI() {
    const raw  = State.profile.name || State.user?.displayName || State.user?.email?.split('@')[0] || 'Estudante';
    const init = raw.charAt(0).toUpperCase();
    const first = raw.split(' ')[0];

    App._setEl('sidebar-name', raw);
    App._setEl('dash-name', first);
    ['sidebar-avatar','profile-avatar'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.textContent = init;
    });
    App._updateXPUI();
  },

  /* ---------------------------------------------------------
     SETTINGS
     --------------------------------------------------------- */
  applySettings() {
    const { theme, accent, sounds, tts, push } = State.settings;
    document.body.classList.toggle('light', theme === 'light');
    document.body.setAttribute('data-accent', accent || 'purple');
    localStorage.setItem('sr_theme',  theme  || 'dark');
    localStorage.setItem('sr_accent', accent || 'purple');

    const dark  = document.getElementById('theme-dark');
    const light = document.getElementById('theme-light');
    if (dark)  dark.classList.toggle('active',  theme !== 'light');
    if (light) light.classList.toggle('active', theme === 'light');

    document.querySelectorAll('.swatch').forEach(s =>
      s.classList.toggle('active', s.getAttribute('data-color') === (accent||'purple')));

    const setChk = (id, val) => { const el=document.getElementById(id); if(el) el.checked=!!val; };
    setChk('set-push',   push);
    setChk('set-sounds', sounds !== false);
    setChk('set-tts',    tts);
  },

  setTheme(t)  { State.settings.theme  = t; App.applySettings(); App._saveSettings(); },
  setAccent(c) { State.settings.accent = c; App.applySettings(); App._saveSettings(); },

  saveSetting(key, val) {
    State.settings[key] = val;
    App._saveSettings();
    if (key === 'push' && val && 'Notification' in window) {
      Notification.requestPermission().then(p => App.toast(p==='granted'?'🔔 Push ativado!':'Permissão negada.'));
    }
  },

  /* ---------------------------------------------------------
     PERFIL
     --------------------------------------------------------- */
  async saveProfile() {
    const name     = (document.getElementById('prof-name').value     || '').trim();
    const course   = (document.getElementById('prof-course').value   || '').trim();
    const semester = (document.getElementById('prof-semester').value || '').trim();
    if (!name) { App.toast('Digite seu nome', 'error'); return; }
    const { db, doc, updateDoc } = window._fb;
    try {
      await updateDoc(doc(db,'users',State.user.uid,'profile','data'), { name, course, semester });
      State.profile = { ...State.profile, name, course, semester };
      App._updateUserUI();
      App.toast('Perfil salvo! ✅');
    } catch(e) { App.toast('Erro ao salvar perfil.', 'error'); }
  },

  _renderProfile() {
    App._setInputVal('prof-name',     State.profile.name     || State.user?.displayName || '');
    App._setInputVal('prof-email',    State.profile.email    || State.user?.email       || '');
    App._setInputVal('prof-course',   State.profile.course   || '');
    App._setInputVal('prof-semester', State.profile.semester || '');

    const init = (State.profile.name || 'U').charAt(0).toUpperCase();
    ['profile-avatar','sidebar-avatar'].forEach(id => {
      const el = document.getElementById(id); if(el) el.textContent = init;
    });

    let days = 1;
    if (State.profile.createdAt?.seconds)
      days = Math.max(1, Math.round((Date.now() - State.profile.createdAt.seconds*1000)/86400000));
    App._setEl('prof-days',     days);
    App._setEl('prof-cards',    State.flashcards.length + State.quizzes.length);
    App._setEl('prof-sessions', State.pomSessions.filter(s=>s.mode==='focus').length);
  },

  /* ---------------------------------------------------------
     DISCIPLINAS
     --------------------------------------------------------- */
  async saveDiscipline() {
    const name   = (document.getElementById('disc-name').value  || '').trim();
    const color  = document.getElementById('disc-color').value  || '#6c63ff';
    const icon   = (document.getElementById('disc-icon').value  || '').trim() || '📚';
    const editId = document.getElementById('disc-edit-id').value;
    if (!name) { App.toast('Digite o nome', 'error'); return; }
    const { db, collection, addDoc, doc, updateDoc } = window._fb;
    try {
      if (editId) {
        await updateDoc(doc(db,'users',State.user.uid,'disciplines',editId), { name, color, icon });
        const i = State.disciplines.findIndex(d=>d.id===editId);
        if (i>-1) State.disciplines[i] = { id:editId, name, color, icon };
      } else {
        const ref = await addDoc(collection(db,'users',State.user.uid,'disciplines'), { name,color,icon });
        State.disciplines.push({ id:ref.id, name,color,icon });
      }
      App.closeModal('modal-discipline');
      App._renderDisciplines();
      App._updateDiscSelects();
      App.toast('Disciplina salva! ✅');
    } catch(e) { App.toast('Erro ao salvar.','error'); }
  },

  async deleteDiscipline(id) {
    if (!confirm('Excluir disciplina?')) return;
    const { db, doc, deleteDoc } = window._fb;
    try {
      await deleteDoc(doc(db,'users',State.user.uid,'disciplines',id));
      State.disciplines = State.disciplines.filter(d=>d.id!==id);
      App._renderDisciplines(); App._updateDiscSelects();
      App.toast('Excluída');
    } catch(e) { App.toast('Erro','error'); }
  },

  editDiscipline(id) {
    const d = State.disciplines.find(x=>x.id===id); if(!d) return;
    document.getElementById('disc-edit-id').value = id;
    document.getElementById('disc-name').value    = d.name;
    document.getElementById('disc-color').value   = d.color || '#6c63ff';
    document.getElementById('disc-icon').value    = d.icon  || '📚';
    document.getElementById('modal-discipline-title').textContent = 'Editar Disciplina';
    App.openModal('modal-discipline');
  },

  _renderDisciplines() {
    const el = document.getElementById('list-disciplines'); if(!el) return;
    if (!State.disciplines.length) { el.innerHTML='<p class="empty-msg">Nenhuma disciplina ainda.</p>'; return; }
    el.innerHTML = State.disciplines.map(d => {
      const cnt = State.flashcards.filter(f=>f.disciplineId===d.id).length
                + State.quizzes.filter(q=>q.disciplineId===d.id).length;
      return `<div class="item-card">
        <div class="item-icon" style="background:${d.color||'#6c63ff'}22;color:${d.color||'#6c63ff'};font-size:1.4rem">${d.icon||'📚'}</div>
        <div class="item-body"><div class="item-title">${App._esc(d.name)}</div><div class="item-sub">${cnt} card(s)</div></div>
        <div class="item-actions">
          <button class="item-btn" onclick="App.editDiscipline('${d.id}')"><i class="fas fa-pen"></i></button>
          <button class="item-btn del" onclick="App.deleteDiscipline('${d.id}')"><i class="fas fa-trash"></i></button>
        </div></div>`;
    }).join('');
  },

  /* ---------------------------------------------------------
     FLASHCARDS
     --------------------------------------------------------- */
  async saveFlashcard() {
    const disciplineId = document.getElementById('fc-discipline').value;
    const subject      = (document.getElementById('fc-subject').value   || '').trim();
    const question     = (document.getElementById('fc-question').value  || '').trim();
    const answer       = (document.getElementById('fc-answer').value    || '').trim();
    const difficulty   = document.getElementById('fc-difficulty').value || 'medio';
    const tags         = (document.getElementById('fc-tags').value      || '').split(',').map(t=>t.trim()).filter(Boolean);
    const editId       = document.getElementById('fc-edit-id').value;
    if (!question || !answer) { App.toast('Preencha pergunta e resposta','error'); return; }
    const { db, collection, addDoc, doc, updateDoc, serverTimestamp } = window._fb;
    const data = { disciplineId, subject, question, answer, difficulty, tags, hits:0, misses:0, reviewCount:0 };
    try {
      if (editId) {
        await updateDoc(doc(db,'users',State.user.uid,'flashcards',editId), { ...data, updatedAt:serverTimestamp() });
        const i = State.flashcards.findIndex(f=>f.id===editId);
        if (i>-1) State.flashcards[i] = { ...State.flashcards[i], ...data, id:editId };
      } else {
        const ref = await addDoc(collection(db,'users',State.user.uid,'flashcards'), { ...data, createdAt:serverTimestamp() });
        State.flashcards.push({ id:ref.id, ...data });
      }
      App.closeModal('modal-flashcard'); App._renderFlashcards(); App._updateStudyCounters();
      App.toast('Flashcard salvo! ✅');
    } catch(e) { App.toast('Erro ao salvar.','error'); console.error(e); }
  },

  async deleteFlashcard(id) {
    if (!confirm('Excluir?')) return;
    const { db, doc, deleteDoc } = window._fb;
    try {
      await deleteDoc(doc(db,'users',State.user.uid,'flashcards',id));
      State.flashcards = State.flashcards.filter(f=>f.id!==id);
      App._renderFlashcards(); App._updateStudyCounters(); App.toast('Excluído');
    } catch(e) { App.toast('Erro','error'); }
  },

  editFlashcard(id) {
    const f = State.flashcards.find(x=>x.id===id); if(!f) return;
    App._updateDiscSelects();
    document.getElementById('fc-edit-id').value    = id;
    document.getElementById('fc-discipline').value = f.disciplineId||'';
    document.getElementById('fc-subject').value    = f.subject||'';
    document.getElementById('fc-question').value   = f.question||'';
    document.getElementById('fc-answer').value     = f.answer||'';
    document.getElementById('fc-difficulty').value = f.difficulty||'medio';
    document.getElementById('fc-tags').value       = (f.tags||[]).join(', ');
    document.getElementById('modal-flashcard-title').textContent = 'Editar Flashcard';
    App.openModal('modal-flashcard');
  },

  _renderFlashcards() {
    const el = document.getElementById('list-flashcards'); if(!el) return;
    const fd = (document.getElementById('filter-fc-disc')||{}).value||'';
    const list = fd ? State.flashcards.filter(f=>f.disciplineId===fd) : State.flashcards;
    if (!list.length) { el.innerHTML='<p class="empty-msg">Nenhum flashcard ainda.</p>'; return; }
    el.innerHTML = list.map(f => {
      const disc = State.disciplines.find(d=>d.id===f.disciplineId);
      return `<div class="item-card">
        <div class="item-icon"><i class="fas fa-clone"></i></div>
        <div class="item-body">
          <div class="item-title">${App._esc((f.question||'').substring(0,65))}${(f.question||'').length>65?'…':''}</div>
          <div class="item-sub">${disc?App._esc(disc.name):'Sem disciplina'} <span class="diff-badge ${f.difficulty||'medio'}">${f.difficulty||'médio'}</span></div>
        </div>
        <div class="item-actions">
          <button class="item-btn" onclick="App.editFlashcard('${f.id}')"><i class="fas fa-pen"></i></button>
          <button class="item-btn del" onclick="App.deleteFlashcard('${f.id}')"><i class="fas fa-trash"></i></button>
        </div></div>`;
    }).join('');
  },

  /* ---------------------------------------------------------
     QUIZZES
     --------------------------------------------------------- */
  async saveQuiz() {
    const disciplineId = document.getElementById('qz-discipline').value;
    const subject   = (document.getElementById('qz-subject').value   ||'').trim();
    const question  = (document.getElementById('qz-question').value  ||'').trim();
    const optA      = (document.getElementById('qz-opt-a').value     ||'').trim();
    const optB      = (document.getElementById('qz-opt-b').value     ||'').trim();
    const optC      = (document.getElementById('qz-opt-c').value     ||'').trim();
    const optD      = (document.getElementById('qz-opt-d').value     ||'').trim();
    const difficulty= document.getElementById('qz-difficulty').value ||'medio';
    const editId    = document.getElementById('qz-edit-id').value;
    if (!question || !optA) { App.toast('Preencha pergunta e opção correta','error'); return; }
    const { db, collection, addDoc, doc, updateDoc, serverTimestamp } = window._fb;
    const options = [optA,optB,optC,optD].filter(Boolean);
    const data = { disciplineId, subject, question, options, correctAnswer:optA, difficulty, hits:0, misses:0 };
    try {
      if (editId) {
        await updateDoc(doc(db,'users',State.user.uid,'quizzes',editId), { ...data, updatedAt:serverTimestamp() });
        const i = State.quizzes.findIndex(q=>q.id===editId);
        if (i>-1) State.quizzes[i] = { ...State.quizzes[i], ...data, id:editId };
      } else {
        const ref = await addDoc(collection(db,'users',State.user.uid,'quizzes'), { ...data, createdAt:serverTimestamp() });
        State.quizzes.push({ id:ref.id, ...data });
      }
      App.closeModal('modal-quiz'); App._renderQuizzes(); App._updateStudyCounters();
      App.toast('Quiz salvo! ✅');
    } catch(e) { App.toast('Erro ao salvar.','error'); console.error(e); }
  },

  async deleteQuiz(id) {
    if (!confirm('Excluir?')) return;
    const { db, doc, deleteDoc } = window._fb;
    try {
      await deleteDoc(doc(db,'users',State.user.uid,'quizzes',id));
      State.quizzes = State.quizzes.filter(q=>q.id!==id);
      App._renderQuizzes(); App.toast('Excluído');
    } catch(e) { App.toast('Erro','error'); }
  },

  _renderQuizzes() {
    const el = document.getElementById('list-quizzes'); if(!el) return;
    if (!State.quizzes.length) { el.innerHTML='<p class="empty-msg">Nenhum quiz ainda.</p>'; return; }
    el.innerHTML = State.quizzes.map(q => {
      const disc = State.disciplines.find(d=>d.id===q.disciplineId);
      return `<div class="item-card">
        <div class="item-icon"><i class="fas fa-list-ul"></i></div>
        <div class="item-body">
          <div class="item-title">${App._esc((q.question||'').substring(0,65))}${(q.question||'').length>65?'…':''}</div>
          <div class="item-sub">${disc?App._esc(disc.name):'Sem disciplina'} · ${(q.options||[]).length} opções <span class="diff-badge ${q.difficulty||'medio'}">${q.difficulty||'médio'}</span></div>
        </div>
        <div class="item-actions">
          <button class="item-btn del" onclick="App.deleteQuiz('${q.id}')"><i class="fas fa-trash"></i></button>
        </div></div>`;
    }).join('');
  },

  /* ---------------------------------------------------------
     NOTAS
     --------------------------------------------------------- */
  async saveNote() {
    const disciplineId = document.getElementById('note-discipline').value;
    const title   = (document.getElementById('note-title-input').value||'').trim();
    const content = (document.getElementById('note-content').value    ||'').trim();
    const editId  = document.getElementById('note-edit-id').value;
    if (!title||!content) { App.toast('Preencha título e conteúdo','error'); return; }
    const { db, collection, addDoc, doc, updateDoc, serverTimestamp } = window._fb;
    const data = { disciplineId, title, content };
    try {
      if (editId) {
        await updateDoc(doc(db,'users',State.user.uid,'notes',editId), { ...data, updatedAt:serverTimestamp() });
        const i = State.notes.findIndex(n=>n.id===editId);
        if (i>-1) State.notes[i] = { ...State.notes[i], ...data, id:editId };
      } else {
        const ref = await addDoc(collection(db,'users',State.user.uid,'notes'), { ...data, createdAt:serverTimestamp() });
        State.notes.push({ id:ref.id, ...data });
      }
      App.closeModal('modal-note'); App._renderNotes(); App.toast('Anotação salva! ✅');
    } catch(e) { App.toast('Erro ao salvar.','error'); }
  },

  async deleteNote(id) {
    if (!confirm('Excluir?')) return;
    const { db, doc, deleteDoc } = window._fb;
    try {
      await deleteDoc(doc(db,'users',State.user.uid,'notes',id));
      State.notes = State.notes.filter(n=>n.id!==id);
      App._renderNotes(); App.toast('Excluída');
    } catch(e) { App.toast('Erro','error'); }
  },

  _renderNotes() {
    const el = document.getElementById('list-notes'); if(!el) return;
    if (!State.notes.length) { el.innerHTML='<p class="empty-msg">Nenhuma anotação ainda.</p>'; return; }
    el.innerHTML = State.notes.map(n => {
      const disc = State.disciplines.find(d=>d.id===n.disciplineId);
      return `<div class="item-card">
        <div class="item-icon"><i class="fas fa-sticky-note"></i></div>
        <div class="item-body">
          <div class="item-title">${App._esc(n.title)}</div>
          <div class="item-sub">${disc?App._esc(disc.name):'Sem disciplina'}</div>
        </div>
        <div class="item-actions">
          <button class="item-btn del" onclick="App.deleteNote('${n.id}')"><i class="fas fa-trash"></i></button>
        </div></div>`;
    }).join('');
  },

  /* ---------------------------------------------------------
     AGENDA
     --------------------------------------------------------- */
  async saveTask() {
    const name         = (document.getElementById('task-name').value     ||'').trim();
    const type         = document.getElementById('task-type').value      ||'estudo';
    const disciplineId = document.getElementById('task-discipline').value||'';
    const date         = document.getElementById('task-date').value      ||'';
    const time         = document.getElementById('task-time').value      ||'';
    const urgency      = document.getElementById('task-urgency').value   ||'media';
    const subjEl       = document.getElementById('task-subjects');
    const subjects     = (subjEl ? subjEl.value : '').trim();
    const notes        = (document.getElementById('task-notes').value    ||'').trim();
    const editId       = document.getElementById('task-edit-id').value;
    if (!name||!date) { App.toast('Preencha nome e data','error'); return; }
    const { db, collection, addDoc, doc, updateDoc, serverTimestamp } = window._fb;
    const data = { name, type, disciplineId, date, time, urgency, subjects, notes, done:false };
    try {
      if (editId) {
        await updateDoc(doc(db,'users',State.user.uid,'tasks',editId), { ...data, updatedAt:serverTimestamp() });
        const i = State.tasks.findIndex(t=>t.id===editId);
        if (i>-1) State.tasks[i] = { ...State.tasks[i], ...data, id:editId };
      } else {
        const ref = await addDoc(collection(db,'users',State.user.uid,'tasks'), { ...data, createdAt:serverTimestamp() });
        State.tasks.push({ id:ref.id, ...data });
      }
      App.closeModal('modal-task'); App._renderAgenda();
      App.toast('Tarefa salva! ✅');
      App.checkNotifications();
    } catch(e) { App.toast('Erro ao salvar.','error'); console.error(e); }
  },

  async deleteTask(id) {
    if (!confirm('Excluir tarefa?')) return;
    const { db, doc, deleteDoc } = window._fb;
    try {
      await deleteDoc(doc(db,'users',State.user.uid,'tasks',id));
      State.tasks = State.tasks.filter(t=>t.id!==id);
      App._renderAgenda(); App.toast('Tarefa excluída');
    } catch(e) { App.toast('Erro','error'); }
  },

  async toggleTask(id) {
    const task = State.tasks.find(t=>t.id===id); if(!task) return;
    task.done = !task.done;
    const { db, doc, updateDoc } = window._fb;
    try { await updateDoc(doc(db,'users',State.user.uid,'tasks',id), { done:task.done }); App._renderAgenda(); } catch(e) {}
  },

  editTask(id) {
    const t = State.tasks.find(x=>x.id===id); if(!t) return;
    App._updateDiscSelects();
    document.getElementById('task-edit-id').value      = id;
    document.getElementById('task-name').value         = t.name||'';
    document.getElementById('task-type').value         = t.type||'estudo';
    document.getElementById('task-discipline').value   = t.disciplineId||'';
    document.getElementById('task-date').value         = t.date||'';
    document.getElementById('task-time').value         = t.time||'';
    document.getElementById('task-urgency').value      = t.urgency||'media';
    const sEl = document.getElementById('task-subjects');
    if (sEl) sEl.value = t.subjects||'';
    document.getElementById('task-notes').value        = t.notes||'';
    document.getElementById('modal-task-title').textContent = 'Editar Tarefa';
    App.openModal('modal-task');
  },

  filterAgenda(btn, filter) {
    document.querySelectorAll('.filter-btn').forEach(b=>b.classList.remove('active'));
    if(btn) btn.classList.add('active');
    State.agendaFilter = filter;
    App._renderAgenda();
  },

  _renderAgenda() {
    const el = document.getElementById('agenda-list'); if(!el) return;
    const today = App._today();
    let list = [...State.tasks].sort((a,b)=>a.date>b.date?1:-1);
    if (State.agendaFilter==='pending') list = list.filter(t=>!t.done&&t.date>=today);
    else if (State.agendaFilter==='done') list = list.filter(t=>t.done);
    else if (State.agendaFilter==='late') list = list.filter(t=>!t.done&&t.date<today);
    if (!list.length) { el.innerHTML='<p class="empty-msg">Nenhuma tarefa nesta categoria.</p>'; return; }
    el.innerHTML = list.map(t => {
      const disc = State.disciplines.find(d=>d.id===t.disciplineId);
      const late = !t.done && t.date < today;
      return `<div class="agenda-item ${t.done?'done':''}" data-urgency="${t.urgency||'media'}">
        <div class="agenda-check ${t.done?'checked':''}" onclick="App.toggleTask('${t.id}')">
          ${t.done?'<i class="fas fa-check"></i>':''}
        </div>
        <div class="agenda-body">
          <div class="agenda-name">${App._esc(t.name)}</div>
          <div class="agenda-meta">
            <span>${App._formatDate(t.date)}${t.time?' · '+t.time:''}</span>
            ${disc?`<span>${App._esc(disc.name)}</span>`:''}
            ${t.subjects?`<span>📋 ${App._esc(t.subjects)}</span>`:''}
            <span class="urgency-badge ${t.urgency||'media'}">${t.urgency||'média'}</span>
            ${late?'<span class="late-badge">ATRASADA</span>':''}
          </div>
        </div>
        <div class="item-actions">
          <button class="item-btn" onclick="App.editTask('${t.id}')"><i class="fas fa-pen"></i></button>
          <button class="item-btn del" onclick="App.deleteTask('${t.id}')"><i class="fas fa-trash"></i></button>
        </div></div>`;
    }).join('');
  },

  /* ---------------------------------------------------------
     NOTIFICAÇÕES + E-MAIL
     --------------------------------------------------------- */
  _notifs: [],

  checkNotifications() {
    const today   = App._today();
    const tom     = App._dayOff(1);
    const in2     = App._dayOff(2);
    const in3     = App._dayOff(3);
    State.tasks.forEach(t => {
      if (t.done) return;
      const disc  = State.disciplines.find(d=>d.id===t.disciplineId);
      const dName = disc ? disc.name : '';
      if (t.date===today) App._addNotif(`📅 Hoje: ${t.name}${dName?' · '+dName:''}`);
      if (t.date===tom) {
        App._addNotif(`⏰ Amanhã: ${t.name}${dName?' · '+dName:''}`);
        if (t.type==='prova') App._sendEmail(t, dName, 'amanhã');
      }
      if (t.date===in2||t.date===in3) {
        const diff = t.date===in2?'em 2 dias':'em 3 dias';
        if (t.type==='prova') { App._addNotif(`⚠️ Prova ${diff}: ${t.name}`); App._sendEmail(t,dName,diff); }
      }
    });
    App._updateNotifBadge();
  },

  _addNotif(msg) {
    const key = App._today() + msg.substring(0,50);
    const seen = JSON.parse(localStorage.getItem('sr_seen')||'[]');
    if (seen.includes(key)) return;
    seen.push(key); if(seen.length>300) seen.splice(0,100);
    localStorage.setItem('sr_seen', JSON.stringify(seen));
    App._notifs.unshift({ msg, ts: new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'}) });
    App._renderNotifPanel();
  },

  _updateNotifBadge() {
    const badge = document.getElementById('notif-badge'); if(!badge) return;
    if (App._notifs.length>0) { badge.classList.remove('hidden'); badge.textContent=App._notifs.length; }
    else badge.classList.add('hidden');
  },

  _renderNotifPanel() {
    const el = document.getElementById('notif-list'); if(!el) return;
    el.innerHTML = App._notifs.length===0
      ? '<p class="notif-empty">Nenhuma notificação</p>'
      : App._notifs.slice(0,15).map(n=>`<div class="notif-item">${n.msg}<div style="font-size:.7rem;color:var(--sub);margin-top:2px">${n.ts}</div></div>`).join('');
    App._updateNotifBadge();
  },

  toggleNotifs() {
    document.getElementById('notif-panel')?.classList.toggle('hidden');
    document.getElementById('notif-badge')?.classList.add('hidden');
  },

  clearNotifs() {
    App._notifs=[];
    document.getElementById('notif-panel')?.classList.add('hidden');
    document.getElementById('notif-badge')?.classList.add('hidden');
    App._renderNotifPanel();
  },

  async _sendEmail(task, discName, whenStr) {
    if (EMAILJS_SERVICE_ID==="SEU_SERVICE_ID") return;
    if (typeof emailjs==='undefined') return;
    const userEmail = State.profile.email || State.user?.email; if(!userEmail) return;
    const userName  = State.profile.name  || 'Estudante';
    const eKey = `em_${task.id}_${whenStr}_${App._today()}`;
    if (localStorage.getItem(eKey)) return;
    localStorage.setItem(eKey, '1');
    const subject = `📚 Lembrete: ${task.type==='prova'?'Prova':'Tarefa'} ${whenStr} — ${task.name}`;
    const message = `Olá, ${userName}! 👋\n\n`
      + `${task.type==='prova'?'🎓 Você tem uma PROVA':'📌 Você tem uma tarefa'} agendada ${whenStr}:\n\n`
      + `📌 ${task.name}\n`
      + (discName ? `📖 Disciplina: ${discName}\n` : '')
      + `📅 Data: ${App._formatDate(task.date)}${task.time?' às '+task.time:''}\n`
      + (task.subjects ? `📋 Assuntos: ${task.subjects}\n` : '')
      + (task.notes    ? `📝 Obs: ${task.notes}\n` : '')
      + `\n${task.type==='prova'?'Hora de revisar! Você consegue! 💪':'Não esqueça! 🚀'}\n\nStudyRecall PRO`;
    try {
      await emailjs.send(EMAILJS_SERVICE_ID, EMAILJS_TEMPLATE_ID, { to_email:userEmail, to_name:userName, subject, message });
    } catch(e) { console.warn('Email error:', e); }
  },

  /* ---------------------------------------------------------
     POMODORO
     --------------------------------------------------------- */
  setPomoMode(mode) {
    if (State.pomo.running) { App.toast('Pause o timer primeiro.','warn'); return; }
    State.pomo.mode = mode;
    document.querySelectorAll('.pomo-tab').forEach(t=>t.classList.remove('active'));
    document.getElementById('ptab-'+mode)?.classList.add('active');
    App._resetPomo();
  },
  updatePomoTimes() {
    State.pomo.times.focus = parseInt(document.getElementById('pomo-focus-min')?.value)||25;
    State.pomo.times.short = parseInt(document.getElementById('pomo-short-min')?.value)||5;
    State.pomo.times.long  = parseInt(document.getElementById('pomo-long-min')?.value)||15;
    if (!State.pomo.running) App._resetPomo();
  },
  togglePomo() { State.pomo.running ? App._pausePomo() : App._startPomo(); },
  resetPomo()  { App._resetPomo(); },

  _startPomo() {
    State.pomo.running = true;
    document.getElementById('pomo-start-btn').innerHTML='<i class="fas fa-pause"></i>';
    const CIRC = 628.318;
    State.pomo.interval = setInterval(()=>{
      State.pomo.remainSec--;
      const m=Math.floor(State.pomo.remainSec/60), s=State.pomo.remainSec%60;
      App._setEl('pomo-time',`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`);
      document.title=`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')} — StudyRecall PRO`;
      const total=App._pomoSec(), prog=(total-State.pomo.remainSec)/total;
      const ring=document.getElementById('pomo-ring-fill');
      if(ring) ring.style.strokeDashoffset = CIRC-(CIRC*prog);
      if(State.pomo.remainSec<=0) App._pomoFinish();
    },1000);
  },

  _pausePomo() {
    State.pomo.running=false; clearInterval(State.pomo.interval); State.pomo.interval=null;
    document.getElementById('pomo-start-btn').innerHTML='<i class="fas fa-play"></i>';
  },

  _stopPomo() {
    State.pomo.running=false; clearInterval(State.pomo.interval); State.pomo.interval=null;
    document.title='StudyRecall PRO';
  },

  _resetPomo() {
    App._stopPomo();
    State.pomo.remainSec = App._pomoSec();
    const m=Math.floor(State.pomo.remainSec/60), s=State.pomo.remainSec%60;
    App._setEl('pomo-time',`${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`);
    document.getElementById('pomo-start-btn').innerHTML='<i class="fas fa-play"></i>';
    const ring=document.getElementById('pomo-ring-fill');
    if(ring) ring.style.strokeDashoffset=0;
  },

  _pomoSec() {
    const map={focus:State.pomo.times.focus,short:State.pomo.times.short,long:State.pomo.times.long};
    return (map[State.pomo.mode]||25)*60;
  },

  async _pomoFinish() {
    App._stopPomo(); App._playSound('finish');
    const mode=State.pomo.mode, mins=App._pomoSec()/60;
    if (mode==='focus') {
      State.stats.pomCount     =(State.stats.pomCount    ||0)+1;
      State.stats.studyMinutes =(State.stats.studyMinutes||0)+mins;
      await App._saveStats();
      await App._savePomoSession(mins);
      await App._recordHistory(0,0,mins);
      App._updateGoalsProgress(); App._checkAchievements();
      App.toast(`🍅 Sessão de ${mins} min concluída!`);
      if (Notification.permission==='granted')
        new Notification('StudyRecall PRO',{body:`Foco de ${mins} min concluído! Descanse. 🎉`});
    } else {
      App.toast('⏰ Pausa concluída! Hora de focar.');
    }
    App._resetPomo(); App._renderPomoHistory(); App._updatePomoCount(); App._renderDashboard();
  },

  async _savePomoSession(mins) {
    const { db, collection, addDoc, serverTimestamp } = window._fb;
    const data = { mode:'focus', minutes:mins, date:App._today() };
    try {
      const ref = await addDoc(collection(db,'users',State.user.uid,'pomodoro_sessions'),{...data,timestamp:serverTimestamp()});
      State.pomSessions.push({ id:ref.id, ...data });
    } catch(e) {}
  },

  _updatePomoCount() {
    const today = App._today();
    const cnt   = State.pomSessions.filter(s=>s.date===today&&s.mode==='focus').length;
    App._setEl('pomo-session-count', `${cnt} sessão(ões) hoje`);
  },

  _renderPomoHistory() {
    const el=document.getElementById('pomo-history-list'); if(!el) return;
    const recent=[...State.pomSessions].filter(s=>s.mode==='focus').reverse().slice(0,15);
    el.innerHTML=recent.length===0
      ?'<p class="empty-msg">Nenhuma sessão ainda.</p>'
      :recent.map(s=>`<div class="pomo-hist-item"><span class="pomo-type">🍅 Foco</span><span>${s.minutes} min</span><span class="pomo-ts">${App._formatDate(s.date)}</span></div>`).join('');
  },

  /* ---------------------------------------------------------
     SESSÃO DE ESTUDO
     --------------------------------------------------------- */
  startStudy(mode) {
    const disc=document.getElementById('study-discipline')?.value||'';
    const diff=document.getElementById('study-difficulty')?.value||'';
    let cards=[];
    if (['flashcard','review','hard','quick','exam'].includes(mode)) {
      let fcs=[...State.flashcards];
      if(disc) fcs=fcs.filter(f=>f.disciplineId===disc);
      if(diff) fcs=fcs.filter(f=>f.difficulty===diff);
      if(mode==='hard')   fcs=fcs.filter(f=>f.difficulty==='dificil');
      if(mode==='review') fcs=fcs.filter(f=>(f.reviewCount||0)>0);
      fcs.forEach(f=>cards.push({...f,_type:'flashcard'}));
    }
    if (['quiz','quick','exam'].includes(mode)) {
      let qzs=[...State.quizzes];
      if(disc) qzs=qzs.filter(q=>q.disciplineId===disc);
      if(diff) qzs=qzs.filter(q=>q.difficulty===diff);
      qzs.forEach(q=>cards.push({...q,_type:'quiz'}));
    }
    cards=App._shuffle(cards);
    if(mode==='quick') cards=cards.slice(0,10);
    if(!cards.length) { App.toast('Nenhum card com esses filtros.','warn'); return; }

    State.session={ mode, cards, cur:0, hits:0, misses:0, startTime:Date.now(), flipped:false, locked:false };
    document.getElementById('study-selector').classList.add('hidden');
    document.getElementById('study-result').classList.add('hidden');
    document.getElementById('study-session').classList.remove('hidden');

    const LABELS={flashcard:'Flashcards',quiz:'Quiz',review:'Revisão',hard:'Difíceis',quick:'Treino Rápido',exam:'Modo Prova'};
    App._setEl('session-mode-label', LABELS[mode]||mode);
    App._renderCard();
  },

  _renderCard() {
    const { session } = State;
    const card=session.cards[session.cur], total=session.cards.length;
    App._setEl('session-progress', `${session.cur+1}/${total}`);
    App._setEl('session-hits',  session.hits);
    App._setEl('session-miss',  session.misses);
    const bar=document.getElementById('session-bar');
    if(bar) bar.style.width=Math.round((session.cur/total)*100)+'%';

    const fcArea=document.getElementById('fc-area');
    const qzArea=document.getElementById('quiz-area');

    if (card._type==='flashcard') {
      fcArea?.classList.remove('hidden'); qzArea?.classList.add('hidden');
      session.flipped=false;
      document.getElementById('flashcard')?.classList.remove('flipped');
      App._setEl('fc-front-text', card.question||'');
      App._setEl('fc-back-text',  card.answer||'');
      document.getElementById('fc-actions')?.classList.add('hidden');
      const disc=State.disciplines.find(d=>d.id===card.disciplineId);
      App._setEl('fc-meta', disc?disc.name:'');
      if(State.settings.tts&&card.question){
        const u=new SpeechSynthesisUtterance(card.question); u.lang='pt-BR';
        window.speechSynthesis.speak(u);
      }
    } else {
      fcArea?.classList.add('hidden'); qzArea?.classList.remove('hidden');
      session.locked=false;
      App._setEl('quiz-num',  `${session.cur+1}/${total}`);
      App._setEl('quiz-question-text', card.question||'');
      document.getElementById('quiz-next')?.classList.add('hidden');
      const opts=document.getElementById('quiz-options-list');
      if(opts) {
        const sh=App._shuffle([...(card.options||[])]);
        opts.innerHTML=sh.map(o=>`<div class="quiz-opt" onclick="App.checkQuiz(this,'${App._esc(card.correctAnswer)}')">${App._esc(o)}</div>`).join('');
      }
    }
  },

  flipCard() {
    if(State.session.flipped) return;
    State.session.flipped=true;
    document.getElementById('flashcard')?.classList.add('flipped');
    document.getElementById('fc-actions')?.classList.remove('hidden');
    App._playSound('success');
  },

  vote(hit) {
    if(hit) State.session.hits++; else State.session.misses++;
    App._setEl('session-hits', State.session.hits);
    App._setEl('session-miss', State.session.misses);
    App._playSound(hit?'success':'error');
    App.nextCard();
  },

  checkQuiz(el, correct) {
    if(State.session.locked) return;
    State.session.locked=true;
    const chosen=(el.textContent||'').trim();
    document.querySelectorAll('.quiz-opt').forEach(o=>{
      o.style.pointerEvents='none';
      if((o.textContent||'').trim()===correct) o.classList.add('correct');
    });
    if(chosen===correct){ el.classList.add('correct'); State.session.hits++; App._playSound('success'); }
    else                 { el.classList.add('wrong');   State.session.misses++; App._playSound('error'); }
    App._setEl('session-hits', State.session.hits);
    App._setEl('session-miss', State.session.misses);
    document.getElementById('quiz-next')?.classList.remove('hidden');
  },

  skipCard() {
    if(State.session.mode==='exam'){ App.toast('Modo prova: sem pular!','warn'); return; }
    const s=State.session;
    s.cards.push(s.cards.splice(s.cur,1)[0]);
    App._renderCard();
  },

  nextCard() {
    State.session.cur++;
    if(State.session.cur>=State.session.cards.length) App._finishSession();
    else App._renderCard();
  },

  async _finishSession() {
    const s=State.session;
    const mins=s.startTime?Math.max(1,Math.round((Date.now()-s.startTime)/60000)):1;
    const total=s.hits+s.misses, pct=total>0?Math.round((s.hits/total)*100):0, xp=s.hits*10+s.misses*2;
    State.stats.hits         =(State.stats.hits        ||0)+s.hits;
    State.stats.misses       =(State.stats.misses      ||0)+s.misses;
    State.stats.studyMinutes =(State.stats.studyMinutes||0)+mins;
    const today=App._today();
    if(State.stats.lastStudyDate!==today){
      const yest=App._dayOff(-1);
      State.stats.streak=State.stats.lastStudyDate===yest?(State.stats.streak||0)+1:1;
      State.stats.lastStudyDate=today;
    }
    await App._saveStats();
    await App._recordHistory(s.hits, s.misses, mins);
    App._updateGoalsProgress(); App._checkAchievements();
    App._setEl('res-total',   total);
    App._setEl('res-hits',    s.hits);
    App._setEl('res-miss',    s.misses);
    App._setEl('res-pct',     pct+'%');
    App._setEl('result-emoji',pct>=80?'🏆':pct>=50?'💪':'📖');
    App._setEl('result-xp',   `+${xp} XP`);
    document.getElementById('study-session')?.classList.add('hidden');
    document.getElementById('study-selector')?.classList.add('hidden');
    document.getElementById('study-result')?.classList.remove('hidden');
  },

  async endSession() { App._resetStudyView(); },

  _resetStudyView() {
    document.getElementById('study-selector')?.classList.remove('hidden');
    document.getElementById('study-session')?.classList.add('hidden');
    document.getElementById('study-result')?.classList.add('hidden');
  },

  async setCardDiff(diff) {
    const card=State.session.cards[State.session.cur];
    if(!card||card._type!=='flashcard') return;
    const { db, doc, updateDoc } = window._fb;
    try { await updateDoc(doc(db,'users',State.user.uid,'flashcards',card.id),{difficulty:diff}); card.difficulty=diff; App.toast(`Dificuldade: ${diff}`); } catch(e){}
  },

  /* ---------------------------------------------------------
     DASHBOARD
     --------------------------------------------------------- */
  _renderDashboard() {
    const hits  = State.stats.hits         ||0;
    const miss  = State.stats.misses       ||0;
    const mins  = State.stats.studyMinutes ||0;
    const streak= State.stats.streak       ||0;
    const total = State.flashcards.length+State.quizzes.length;
    const ans   = hits+miss;
    const pct   = ans>0?Math.round((hits/ans)*100):0;
    const hours = (mins/60).toFixed(1);

    App._setEl('dash-total',  total);
    App._setEl('dash-hits',   hits);
    App._setEl('dash-miss',   miss);
    App._setEl('dash-pct',    pct+'%');
    App._setEl('dash-streak', streak);
    App._setEl('dash-time',   hours+'h');

    const name=(State.profile.name||State.user?.displayName||'Estudante').split(' ')[0];
    App._setEl('dash-name', name);

    const now=new Date();
    const ds=now.toLocaleDateString('pt-BR',{weekday:'long',day:'numeric',month:'long'});
    App._setEl('dash-date', ds.charAt(0).toUpperCase()+ds.slice(1));

    // Gráficos
    const labels=[], hArr=[], mArr=[];
    for(let i=6;i>=0;i--){
      const d=new Date(Date.now()-i*86400000);
      labels.push(d.toLocaleDateString('pt-BR',{weekday:'short'}));
      const h=State.history[d.toISOString().split('T')[0]]||{};
      hArr.push(h.hits||0); mArr.push(h.misses||0);
    }
    App._lineChart('chart-weekly',labels,[{label:'Acertos',data:hArr,color:'#10b981'},{label:'Erros',data:mArr,color:'#ef4444'}]);
    App._pieChart('chart-pie',['Acertos','Erros'],[hits,miss],['#10b981','#ef4444']);

    // Disciplinas
    const dEl=document.getElementById('dash-disciplines');
    if(dEl){
      if(!State.disciplines.length){dEl.innerHTML='<p class="empty-msg">Nenhuma disciplina.</p>';}
      else{
        const counts=State.disciplines.map(d=>({...d,cnt:State.flashcards.filter(f=>f.disciplineId===d.id).length+State.quizzes.filter(q=>q.disciplineId===d.id).length}));
        const max=Math.max(1,...counts.map(d=>d.cnt));
        dEl.innerHTML=counts.map(d=>`<div class="discipline-row">
          <div class="disc-dot" style="background:${d.color||'#6c63ff'}"></div>
          <div class="disc-name">${App._esc(d.name)}</div>
          <div class="disc-bar-wrap"><div class="disc-bar-fill" style="width:${Math.round((d.cnt/max)*100)}%;background:${d.color||'#6c63ff'}"></div></div>
          <div class="disc-count">${d.cnt}</div>
        </div>`).join('');
      }
    }

    // Metas
    const vals=App._goalValues();
    const gEl=document.getElementById('dash-goals-list');
    if(gEl) gEl.innerHTML=App._goalDefs.filter(g=>g.type==='daily').map(g=>{
      const cur=vals[g.key]||0, p2=Math.min(100,Math.round((cur/g.target)*100));
      return `<div class="dash-goal-item"><span>${g.icon}</span><span style="flex:1;font-size:.85rem">${g.label}</span><div class="dash-goal-bar"><div class="dash-goal-bar-fill" style="width:${p2}%"></div></div><span style="font-size:.78rem;color:var(--sub)">${cur}/${g.target}</span></div>`;
    }).join('');

    // Agenda
    const today=App._today();
    const up=State.tasks.filter(t=>!t.done&&t.date>=today).sort((a,b)=>a.date>b.date?1:-1).slice(0,5);
    const aEl=document.getElementById('dash-agenda-list');
    if(aEl) aEl.innerHTML=!up.length?'<p class="empty-msg">Nenhuma tarefa próxima.</p>'
      :up.map(t=>`<div class="dash-agenda-item"><strong>${App._esc(t.name)}</strong><div style="font-size:.78rem;color:var(--sub);margin-top:3px">${App._formatDate(t.date)}${t.time?' · '+t.time:''} <span class="urgency-badge ${t.urgency||'media'}">${t.urgency||'média'}</span></div></div>`).join('');
  },

  /* ---------------------------------------------------------
     HISTÓRICO
     --------------------------------------------------------- */
  setPeriod(btn, days) {
    document.querySelectorAll('.period-btn').forEach(b=>b.classList.remove('active'));
    if(btn) btn.classList.add('active');
    State.histPeriod=days; App._renderHistory();
  },

  _renderHistory() {
    const days=State.histPeriod||7;
    const labels=[],hArr=[],mArr=[];
    for(let i=days-1;i>=0;i--){
      const dk=App._dayOff(-i);
      labels.push(dk.slice(5));
      const h=State.history[dk]||{};
      hArr.push(h.hits||0); mArr.push(h.misses||0);
    }
    App._lineChart('chart-history-daily',labels,[{label:'Acertos',data:hArr,color:'#10b981'},{label:'Erros',data:mArr,color:'#ef4444'}]);
    App._pieChart('chart-history-pie',['Acertos','Erros'],[hArr.reduce((a,b)=>a+b,0),mArr.reduce((a,b)=>a+b,0)],['#10b981','#ef4444']);

    const dData=State.disciplines.map(d=>({name:d.name,color:d.color||'#6c63ff',cnt:State.flashcards.filter(f=>f.disciplineId===d.id).length+State.quizzes.filter(q=>q.disciplineId===d.id).length})).filter(d=>d.cnt>0);
    App._barChart('chart-disciplines',dData.map(d=>d.name),[{label:'Cards',data:dData.map(d=>d.cnt),color:'#6c63ff'}]);

    const hpEl=document.getElementById('hist-pomo-list');
    const htEl=document.getElementById('hist-pomo-total');
    if(hpEl){
      const sessions=[...State.pomSessions].filter(s=>s.mode==='focus').reverse().slice(0,20);
      if(htEl) htEl.textContent=sessions.length+' sessão(ões)';
      hpEl.innerHTML=!sessions.length?'<p class="empty-msg">Nenhuma sessão ainda.</p>'
        :sessions.map(s=>`<div class="pomo-hist-item"><span class="pomo-type">🍅 Foco</span><span>${s.minutes} min</span><span class="pomo-ts">${App._formatDate(s.date)}</span></div>`).join('');
    }
  },

  exportHistory() {
    const rows=['Data,Acertos,Erros,Minutos'];
    Object.entries(State.history).sort().forEach(([d,h])=>rows.push(`${d},${h.hits||0},${h.misses||0},${h.minutes||0}`));
    App._download(rows.join('\n'),'historico_studyrecall.csv','text/csv');
  },

  exportBackup() {
    App._download(JSON.stringify({exportedAt:new Date().toISOString(),profile:State.profile,disciplines:State.disciplines,flashcards:State.flashcards,quizzes:State.quizzes,notes:State.notes,tasks:State.tasks,stats:State.stats,history:State.history},null,2),'backup_studyrecall.json','application/json');
  },

  importBackup(evt) {
    const f=evt.target.files[0]; if(!f) return;
    new FileReader().onload=(e)=>{ try{ JSON.parse(e.target.result); App.toast('Backup lido! Reimporte via painel.'); }catch{ App.toast('Arquivo inválido.','error'); } };
    new FileReader().readAsText(f);
  },

  syncData() {
    App.toast('Sincronizando...');
    App.loadAll().then(()=>{ App._renderDashboard(); App.toast('Sincronizado! ✅'); });
  },

  /* ---------------------------------------------------------
     METAS & XP
     --------------------------------------------------------- */
  _goalDefs:[
    {id:'cards_day', icon:'🃏',label:'Cards estudados hoje', key:'cardsToday',target:20,type:'daily'},
    {id:'time_day',  icon:'⏱️',label:'Minutos de estudo hoje',key:'minsToday', target:30,type:'daily'},
    {id:'pomo_day',  icon:'🍅',label:'Sessões Pomodoro hoje', key:'pomToday',  target:2, type:'daily'},
    {id:'streak',    icon:'🔥',label:'Dias consecutivos',     key:'streak',    target:7, type:'weekly'},
    {id:'cards_week',icon:'📚',label:'Cards na semana',       key:'cardsWeek', target:100,type:'weekly'},
    {id:'time_week', icon:'🕐',label:'Minutos na semana',     key:'minsWeek',  target:120,type:'weekly'},
  ],

  _goalValues() {
    const today=App._today(), h=State.history[today]||{};
    const weekCards=()=>{let s=0;for(let i=0;i<7;i++){const dk=App._dayOff(-i);const dh=State.history[dk]||{};s+=(dh.hits||0)+(dh.misses||0);}return s;};
    const weekMins =()=>{let s=0;for(let i=0;i<7;i++){const dk=App._dayOff(-i);s+=(State.history[dk]||{}).minutes||0;}return s;};
    return {
      cardsToday:(h.hits||0)+(h.misses||0),
      minsToday: h.minutes||0,
      pomToday:  State.pomSessions.filter(s=>s.date===today&&s.mode==='focus').length,
      streak:    State.stats.streak||0,
      cardsWeek: weekCards(),
      minsWeek:  weekMins(),
    };
  },

  _updateGoalsProgress() {
    const vals=App._goalValues();
    const render=(defs,cid)=>{
      const el=document.getElementById(cid); if(!el) return;
      el.innerHTML=defs.map(g=>{
        const cur=vals[g.key]||0, p=Math.min(100,Math.round((cur/g.target)*100));
        return `<div class="goal-item"><div class="goal-icon">${g.icon}</div><div class="goal-body"><div class="goal-label">${g.label}</div><div class="goal-bar-wrap"><div class="goal-bar-fill" style="width:${p}%"></div></div></div><div class="goal-count">${cur}/${g.target}</div></div>`;
      }).join('');
    };
    render(App._goalDefs.filter(g=>g.type==='daily'),  'daily-goals-list');
    render(App._goalDefs.filter(g=>g.type==='weekly'), 'weekly-goals-list');
  },

  _xpLevel() {
    const xp=(State.stats.hits||0)*10+(State.stats.pomCount||0)*50;
    let lvl=1,rem=xp;
    while(rem>=lvl*100){rem-=lvl*100;lvl++;}
    return{xp,level:lvl,current:rem,needed:lvl*100};
  },

  _rankName(l){const r=['','Iniciante','Aprendiz','Estudioso','Dedicado','Focado','Expert','Mestre','Lendário','Guru'];return r[Math.min(l,r.length-1)]||'Guru';},

  _updateXPUI() {
    const{xp,level,current,needed}=App._xpLevel();
    const pct=Math.round((current/needed)*100);
    App._setEl('xp-level-badge','Nível '+level);
    App._setEl('xp-rank-name', App._rankName(level));
    App._setEl('xp-current',   current+' XP');
    App._setEl('xp-next',      needed+' XP');
    const b=document.getElementById('xp-bar-fill'); if(b) b.style.width=pct+'%';
    App._setEl('sidebar-xp', `Nível ${level} · ${xp} XP`);
  },

  _achDefs:[
    {id:'first_card', emoji:'🌱',name:'Iniciante',    desc:'Crie seu primeiro card',       check:()=>State.flashcards.length+State.quizzes.length>=1},
    {id:'first_goal', emoji:'🎯',name:'Primeira Meta', desc:'Estude 20 cards em um dia',   check:()=>{const h=State.history[App._today()]||{};return(h.hits||0)+(h.misses||0)>=20;}},
    {id:'on_fire',    emoji:'🔥',name:'Chamas',         desc:'3 dias seguidos',              check:()=>(State.stats.streak||0)>=3},
    {id:'perfect',    emoji:'💯',name:'Perfeição',     desc:'100 acertos totais',           check:()=>(State.stats.hits||0)>=100},
    {id:'portfolio',  emoji:'📁',name:'Portfólio',     desc:'50 cards criados',             check:()=>State.flashcards.length+State.quizzes.length>=50},
    {id:'speed',      emoji:'⚡',name:'Veloz',          desc:'5 sessões Pomodoro',           check:()=>(State.stats.pomCount||0)>=5},
    {id:'champion',   emoji:'🏆',name:'Campeão',       desc:'500 acertos',                  check:()=>(State.stats.hits||0)>=500},
    {id:'star',       emoji:'⭐',name:'Estrela',        desc:'7 dias seguidos',              check:()=>(State.stats.streak||0)>=7},
    {id:'genius',     emoji:'🧠',name:'Gênio',          desc:'1000 acertos',                 check:()=>(State.stats.hits||0)>=1000},
  ],

  _checkAchievements() {
    const unlocked=Array.isArray(State.stats.achievements)?[...State.stats.achievements]:[];
    let changed=false;
    App._achDefs.forEach(a=>{
      if(!unlocked.includes(a.id)&&a.check()){
        unlocked.push(a.id); changed=true;
        App.toast(`🏅 Conquista: ${a.name}!`);
        App._addNotif(`🏅 ${a.name} — ${a.desc}`);
      }
    });
    if(changed){State.stats.achievements=unlocked;App._saveStats();}
    const el=document.getElementById('achievements-grid'); if(!el) return;
    el.innerHTML=App._achDefs.map(a=>`<div class="achievement ${unlocked.includes(a.id)?'unlocked':'locked'}"><div class="achievement-emoji">${a.emoji}</div><div class="achievement-name">${a.name}</div><div class="achievement-desc">${a.desc}</div></div>`).join('');
  },

  /* ---------------------------------------------------------
     CHARTS
     --------------------------------------------------------- */
  _chartBase(){
    const dark=!document.body.classList.contains('light');
    const tc=dark?'#94a3b8':'#6b7280',gc=dark?'rgba(255,255,255,0.05)':'rgba(0,0,0,0.05)';
    return{plugins:{legend:{labels:{color:tc,font:{family:'DM Sans'},boxWidth:12}}},
      scales:{x:{ticks:{color:tc,font:{size:11}},grid:{color:gc}},y:{ticks:{color:tc,font:{size:11}},grid:{color:gc},beginAtZero:true}},
      responsive:true,maintainAspectRatio:true,animation:{duration:500}};
  },

  _lineChart(id,labels,datasets){
    const c=document.getElementById(id); if(!c) return;
    if(State.charts[id]) State.charts[id].destroy();
    State.charts[id]=new Chart(c.getContext('2d'),{type:'line',data:{labels,datasets:datasets.map(d=>({label:d.label,data:d.data,borderColor:d.color,backgroundColor:d.color+'22',borderWidth:2,fill:true,tension:0.4,pointBackgroundColor:d.color,pointRadius:3}))},options:App._chartBase()});
  },

  _pieChart(id,labels,data,colors){
    const c=document.getElementById(id); if(!c) return;
    if(State.charts[id]) State.charts[id].destroy();
    const dark=!document.body.classList.contains('light');
    State.charts[id]=new Chart(c.getContext('2d'),{type:'doughnut',data:{labels,datasets:[{data,backgroundColor:colors,borderWidth:0,hoverOffset:6}]},options:{responsive:true,maintainAspectRatio:true,cutout:'65%',plugins:{legend:{position:'bottom',labels:{color:dark?'#94a3b8':'#6b7280',font:{family:'DM Sans'},boxWidth:12}}},animation:{duration:500}}});
  },

  _barChart(id,labels,datasets){
    const c=document.getElementById(id); if(!c) return;
    if(State.charts[id]) State.charts[id].destroy();
    State.charts[id]=new Chart(c.getContext('2d'),{type:'bar',data:{labels,datasets:datasets.map(d=>({label:d.label,data:d.data,backgroundColor:d.color+'bb',borderColor:d.color,borderWidth:1,borderRadius:6}))},options:App._chartBase()});
  },

  /* ---------------------------------------------------------
     TABS, MODAIS, SELECTS, COUNTERS
     --------------------------------------------------------- */
  switchTab(btn, tab) {
    document.querySelectorAll('.tab-btn').forEach(b=>b.classList.remove('active'));
    if(btn) btn.classList.add('active');
    document.querySelectorAll('.tab-content').forEach(t=>{t.classList.remove('active');t.classList.add('hidden');});
    const el=document.getElementById('tab-'+tab);
    if(el){el.classList.remove('hidden');el.classList.add('active');}
  },

  openModal(id) {
    const m=document.getElementById(id); if(!m) return;
    m.querySelectorAll('input:not([type=hidden]):not([type=color]):not([type=file]),textarea').forEach(e=>e.value='');
    m.querySelectorAll('select').forEach(e=>e.selectedIndex=0);
    m.querySelectorAll('[id$="-edit-id"]').forEach(e=>e.value='');
    const TITLES={'modal-discipline':'Nova Disciplina','modal-flashcard':'Novo Flashcard','modal-quiz':'Novo Quiz','modal-note':'Nova Anotação','modal-task':'Nova Tarefa'};
    const t=m.querySelector('.modal-header h3'); if(t&&TITLES[id]) t.textContent=TITLES[id];
    App._updateDiscSelects();
    m.classList.remove('hidden');
  },

  closeModal(id) { document.getElementById(id)?.classList.add('hidden'); },

  _updateDiscSelects() {
    ['fc-discipline','qz-discipline','note-discipline','task-discipline','study-discipline','filter-fc-disc'].forEach(id=>{
      const el=document.getElementById(id); if(!el) return;
      const prev=el.value, isAll=['study-discipline','filter-fc-disc'].includes(id);
      el.innerHTML=`<option value="">${isAll?'Todas':'Sem disciplina'}</option>`
        +State.disciplines.map(d=>`<option value="${d.id}">${App._esc(d.name)}</option>`).join('');
      if(prev) el.value=prev;
    });
  },

  _updateStudyCounters() {
    const el=document.getElementById('study-counters'); if(!el) return;
    const total=State.flashcards.length+State.quizzes.length;
    const hard=State.flashcards.filter(f=>f.difficulty==='dificil').length;
    const rev=State.flashcards.filter(f=>(f.reviewCount||0)>0).length;
    el.innerHTML=`<div class="study-counter"><i class="fas fa-layer-group"></i> ${total} cards</div><div class="study-counter"><i class="fas fa-fire"></i> ${hard} difíceis</div><div class="study-counter"><i class="fas fa-redo"></i> ${rev} p/ revisão</div>`;
  },

  /* ---------------------------------------------------------
     SOM, TOAST, UTILS
     --------------------------------------------------------- */
  _playSound(type){
    if(!State.settings.sounds) return;
    const el=document.getElementById({success:'snd-success',error:'snd-error',finish:'snd-finish'}[type]);
    if(el){el.currentTime=0;el.play().catch(()=>{});}
  },

  toast(msg,type='success'){
    const el=document.getElementById('toast'); if(!el) return;
    el.textContent=msg;
    el.style.borderLeft=`4px solid ${type==='error'?'var(--danger)':type==='warn'?'var(--warn)':'var(--success)'}`;
    el.classList.remove('hidden');
    clearTimeout(App._toastTimer);
    App._toastTimer=setTimeout(()=>el.classList.add('hidden'),3200);
  },

  _esc(s){if(!s)return'';return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');},
  _shuffle(a){const b=[...a];for(let i=b.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[b[i],b[j]]=[b[j],b[i]];}return b;},
  _today(){return new Date().toISOString().split('T')[0];},
  _dayOff(n){return new Date(Date.now()+n*86400000).toISOString().split('T')[0];},
  _formatDate(ds){if(!ds)return'';const[y,m,d]=ds.split('-');return`${d}/${m}/${y}`;},
  _setEl(id,val){const e=document.getElementById(id);if(e)e.textContent=val;},
  _setInputVal(id,val){const e=document.getElementById(id);if(e)e.value=val;},
  _download(content,filename,mime){const b=new Blob([content],{type:mime}),u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=filename;document.body.appendChild(a);a.click();document.body.removeChild(a);URL.revokeObjectURL(u);},
};

/* =========================================================
   START
   ========================================================= */
document.addEventListener('DOMContentLoaded', () => App.init());
