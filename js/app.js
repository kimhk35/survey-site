/*
  생활 속 수학 경험 설문 동작.
  화면 순서: 시작, 기본 정보, 1부 안내, 가, 나, 2부 안내, 다, 라, 마, 바, 확인, 마침.
  응답은 기기에 임시로 저장했다가 보내기를 누르면 Supabase로 전송합니다.
*/
(function () {
  'use strict';

  const S = window.SURVEY;
  const C = window.SURVEY_CONFIG || {};
  const STORE_KEY = 'adult-survey-' + S.version;
  const BASICS = window.SURVEY_BASICS;
  /* 주소 끝에 ?preview 를 붙이면 저장하지 않는 연습 화면입니다. */
  const LIVE = !new URLSearchParams(window.location.search).has('preview');
  let info = null;
  let infoError = false;

  const app = document.getElementById('app');
  const rulerRow = document.getElementById('ruler-row');
  const ruler = document.getElementById('ruler');
  const countEl = document.getElementById('count');
  const band = document.getElementById('band');

  const ALL_ITEMS = [];
  S.sections.forEach(function (sec) {
    sec.items.forEach(function (it) { ALL_ITEMS.push({ sec: sec, item: it }); });
  });
  const TOTAL = ALL_ITEMS.length;

  const STEPS = ['welcome', 'info'];
  S.parts.forEach(function (part) {
    STEPS.push('part:' + part.id);
    S.sections.forEach(function (sec) {
      if (sec.part === part.id) { STEPS.push('sec:' + sec.id); }
    });
  });
  STEPS.push('review', 'done');

  /* ---------- 상태 ---------- */

  function freshState() {
    return {
      step: 0,
      answers: {},
      helpNeed: null,
      memo: '',
      consent: false,
      consentVersion: null,
      submissionId: null,
      name: '',
      basics: {},
      afterInfo: 0,
      proxyRead: false,
      startedAt: null,
      fs: '1',
      tts: false,
      resumeAt: 0,
      sent: null
    };
  }

  function loadState() {
    try {
      const raw = window.localStorage.getItem(STORE_KEY);
      if (raw) { return Object.assign(freshState(), JSON.parse(raw)); }
    } catch (err) { /* 저장소를 쓸 수 없는 환경에서는 기억 없이 진행합니다. */ }
    return freshState();
  }

  /* 이름은 기기에 남기지 않습니다. 창을 닫았다 열면 이름만 다시 받습니다. */
  function saveState() {
    try { window.localStorage.setItem(STORE_KEY, JSON.stringify(Object.assign({}, state, { name: '' }))); } catch (err) { /* 무시 */ }
  }

  function clearStore() {
    try { window.localStorage.removeItem(STORE_KEY); } catch (err) { /* 무시 */ }
  }

  let state = loadState();
  let showGaps = false;
  let sending = false;
  let sendError = '';

  /* ---------- 도우미 ---------- */

  function esc(value) {
    return String(value).replace(/[&<>']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '\'': '&#39;' }[ch];
    });
  }

  function basicsMissing() {
    const list = BASICS.filter(function (b) { return !state.basics[b.id]; }).map(function (b) { return b.id; });
    if (!state.name.trim()) { list.unshift('name'); }
    return list;
  }
  function newId() {
    if (window.crypto.randomUUID) { return window.crypto.randomUUID(); }
    const b = window.crypto.getRandomValues(new Uint8Array(16));
    b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
    const h = Array.from(b, function (x) { return x.toString(16).padStart(2, '0'); }).join('');
    return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-');
  }
  function rpc(name, body) {
    return fetch(C.supabaseUrl + '/rest/v1/rpc/' + name, {
      method: 'POST',
      headers: { 'apikey': C.supabaseKey, 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    });
  }
  async function loadInfo() {
    infoError = false;
    try {
      const res = await rpc('adult_survey_info');
      if (!res.ok) { throw new Error(); }
      info = await res.json();
      if (state.consentVersion !== info.consent_version) { state.consent = false; state.consentVersion = info.consent_version; saveState(); }
    } catch (err) { infoError = true; }
    if (currentStep() === 'welcome') { render({ keepScroll: true }); }
  }

  function key(n) { return 'q' + n; }
  function isAnswered(n) { return state.answers[key(n)] !== undefined; }
  function answeredCount() { return ALL_ITEMS.filter(function (x) { return isAnswered(x.item.n); }).length; }
  function sectionOf(id) { return S.sections.find(function (sec) { return sec.id === id; }); }
  function partOf(id) { return S.parts.find(function (part) { return part.id === id; }); }
  function currentStep() { return STEPS[state.step]; }

  function missingIn(sec) {
    const list = sec.items.filter(function (it) { return !isAnswered(it.n); }).map(function (it) { return key(it.n); });
    if (sec.filter && !state.helpNeed) { list.unshift('help_need'); }
    return list;
  }

  function calendarCells() {
    let cells = '';
    for (let i = 0; i < 28; i += 1) { cells += '<i></i>'; }
    return cells;
  }

  /* ---------- 위쪽 띠 ---------- */

  function renderTop() {
    const step = currentStep();
    const inSurvey = step.indexOf('part:') === 0 || step.indexOf('sec:') === 0 || step === 'review';
    rulerRow.hidden = !inSurvey;

    let curSec = null;
    let partId = null;
    if (step.indexOf('sec:') === 0) { curSec = sectionOf(step.slice(4)); partId = curSec.part; }
    if (step.indexOf('part:') === 0) { partId = step.slice(5); }

    if (inSurvey) {
      let html = '';
      S.sections.forEach(function (sec) {
        sec.items.forEach(function (it, idx) {
          const cls = ['tick'];
          if (idx === 0) { cls.push('first'); }
          if (isAnswered(it.n)) { cls.push('on'); }
          if (curSec && curSec.id === sec.id) { cls.push('cur'); }
          html += '<span class=\'' + cls.join(' ') + '\'></span>';
        });
      });
      ruler.innerHTML = html;
      countEl.textContent = TOTAL + '문항 가운데 ' + answeredCount() + '문항 응답';
    }

    if (partId && step.indexOf('sec:') === 0) {
      const part = partOf(partId);
      const glyph = partId === 'now'
        ? '<span class=\'glyph-tag\' aria-hidden=\'true\'></span>'
        : '<span class=\'glyph-cal\' aria-hidden=\'true\'>' + calendarCells() + '</span>';
      band.dataset.part = partId;
      band.innerHTML = '<div class=\'band-in\'>' + glyph + '<span>' + esc(part.band) + '</span></div>';
      band.hidden = false;
    } else {
      band.hidden = true;
    }

    document.querySelectorAll('.fs button').forEach(function (btn) {
      btn.setAttribute('aria-pressed', String(btn.dataset.fs === state.fs));
    });
    document.documentElement.dataset.fs = state.fs;
  }

  /* ---------- 화면 ---------- */

  function welcomeHTML() {
    const resumed = answeredCount() > 0;
    const minutes = C.minutes ? '<li>응답에는 약 ' + esc(C.minutes) + '분이 걸립니다.</li>' : '';
    const open = Boolean(info && (info.is_open || !LIVE));
    const canStart = open && state.consent;
    let consentBlock;
    if (infoError) {
      consentBlock = '<div class=\'gap-notice\' role=\'alert\'><p>안내를 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.</p>' +
        '<div class=\'actions\'><button type=\'button\' class=\'btn\' data-act=\'reload\'>다시 불러오기</button></div></div>';
    } else if (!info) {
      consentBlock = '<p class=\'lead\'>안내를 불러오는 중입니다.</p>';
    } else if (!open) {
      consentBlock = '<div class=\'gap-notice closed\'><p>지금은 응답을 받지 않습니다. 설문이 열리면 이 화면에서 참여할 수 있습니다.</p></div>';
    } else {
      consentBlock = '<section class=\'consent\'><h2>참여 안내</h2>' +
        '<p class=\'consent-text\'>' + esc(info.consent_text) + '</p>' +
        '<label class=\'check\'><input type=\'checkbox\' id=\'consent\'' + (state.consent ? ' checked' : '') + '>' +
        '<span>' + esc(C.agree) + '</span></label></section>';
    }

    return '<section class=\'hero\'>' +
      '<h1 tabindex=\'-1\'>생활 속 수학을 어떻게 느끼고 계신가요?</h1>' +
      '<p class=\'lead\'>물건값을 비교하고 시간을 계산하는 것 같은 생활 속 수학에 대한 생각과 경험을 여쭙니다. 시험이 아니며 맞는 답과 틀린 답이 없습니다.</p>' +
      '<div class=\'twoparts\'>' +
        '<div class=\'partcard\'><div class=\'bigtag\' aria-hidden=\'true\'>지금</div>' +
          '<div><strong>1부 지금의 생각</strong><span>자신감과 쓸모를 묻는 11문항</span></div></div>' +
        '<div class=\'partcard\'><div class=\'bigcal\' aria-hidden=\'true\'><div class=\'bigcal-grid\'>' + calendarCells() + '</div>' +
          '<div class=\'bigcal-cap\'><span>4주 전</span><span>오늘</span></div></div>' +
          '<div><strong>2부 지난 4주의 경험</strong><span>실제로 있었던 일을 묻는 22문항</span></div></div>' +
      '</div>' +
      '<ul class=\'howto\'>' +
        '<li>문항마다 다섯 가지 가운데 하나를 고릅니다.</li>' +
        '<li>2부에서 번호로 답하기 어려우면 문항 아래의 점선 단추를 고릅니다.</li>' +
        '<li>글자가 작으면 화면 위쪽의 가 단추로 키울 수 있고, 소리로 듣기를 누르면 문항을 읽어 드립니다.</li>' +
        '<li>중간에 창을 닫아도 이 기기에서는 이어서 답할 수 있습니다.</li>' +
        minutes +
      '</ul>' +
      consentBlock +
      (open ? '<div class=\'actions\'>' +
        '<button type=\'button\' class=\'btn primary grow\' data-act=\'start\'' + (canStart ? '' : ' disabled') + '>' +
          (resumed ? '이어서 답하기' : '설문 시작하기') + '</button>' +
        (resumed ? '<button type=\'button\' class=\'btn\' data-act=\'reset\'>처음부터 다시 하기</button>' : '') +
      '</div>' : '') +
      (LIVE ? '' : '<p class=\'foot\'>연습 화면입니다. 응답은 어디에도 저장되지 않습니다.</p>') +
      (C.operator ? '<p class=\'foot\'>' + esc(C.operator) + (info && info.contact ? ' | 문의 ' + esc(info.contact) : '') + '</p>' : '') +
      '</section>';
  }

  function infoHTML() {
    const lack = showGaps ? basicsMissing() : [];
    const cls = function (id) { return 'filter basic' + (lack.indexOf(id) >= 0 ? ' missing' : ''); };
    return '<section class=\'sec\'><h2 tabindex=\'-1\'>먼저 기본 정보를 여쭙니다.</h2>' +
      '<p class=\'lead\'>이름은 응답과 따로 보관하고 연구 결과에는 쓰지 않습니다.</p>' +
      '<div class=\'' + cls('name') + '\' id=\'item-name\'><div class=\'field\' style=\'margin-top:0\'><label for=\'name\'>이름</label>' +
        '<input id=\'name\' type=\'text\' autocomplete=\'name\' maxlength=\'40\' value=\'' + esc(state.name) + '\'></div>' +
        '<p class=\'missing-msg\'>이름을 적어 주세요.</p></div>' +
      BASICS.map(function (b) {
        return '<div class=\'' + cls(b.id) + '\' id=\'item-' + b.id + '\'><fieldset style=\'margin-top:0\'><legend>' + esc(b.label) + '</legend>' +
          '<div class=\'scale\' style=\'margin-top:0.8rem\'>' +
          b.options.map(function (o) { return optionHTML(b.id, o[0], o[1], '', state.basics[b.id] === o[0]); }).join('') +
          '</div></fieldset><p class=\'missing-msg\'>하나를 골라 주세요.</p></div>';
      }).join('') +
      '<div class=\'actions\'><button type=\'button\' class=\'btn\' data-act=\'prev\'>이전</button>' +
      '<button type=\'button\' class=\'btn primary grow\' data-act=\'next\'>다음</button></div></section>';
  }

  function partHTML(part) {
    const art = part.id === 'now'
      ? '<div class=\'bigtag\' aria-hidden=\'true\'>지금</div>'
      : '<div class=\'bigcal\' aria-hidden=\'true\'><div class=\'bigcal-grid\'>' + calendarCells() + '</div>' +
        '<div class=\'bigcal-cap\'><span>4주 전</span><span>오늘</span></div></div>';
    return '<section class=\'turn\' data-part=\'' + part.id + '\'>' +
      '<p class=\'kicker\'>' + esc(part.label + ' ' + part.title) + '</p>' +
      '<h1 tabindex=\'-1\'>' + esc(part.headline) + '</h1>' +
      '<p class=\'body\'>' + esc(part.body) + '</p>' + art +
      '<div class=\'actions\'>' +
        '<button type=\'button\' class=\'btn\' data-act=\'prev\'>이전</button>' +
        '<button type=\'button\' class=\'btn primary grow\' data-act=\'next\'>' + esc(part.label) + ' 시작하기</button>' +
      '</div></section>';
  }

  function optionHTML(name, value, label, badge, checked) {
    return '<label class=\'opt' + (checked ? ' on' : '') + '\'>' +
      '<input type=\'radio\' name=\'' + name + '\' value=\'' + value + '\'' + (checked ? ' checked' : '') + '>' +
      (badge ? '<span class=\'badge\' aria-hidden=\'true\'>' + badge + '</span>' : '') +
      '<span>' + esc(label) + '</span></label>';
  }

  function itemHTML(sec, it) {
    const k = key(it.n);
    const cur = state.answers[k];
    const scale = S.scales[sec.scale];
    const lack = showGaps && cur === undefined;
    return '<article class=\'item' + (lack ? ' missing' : '') + '\' id=\'item-' + k + '\'>' +
      '<div class=\'stemrow\'><span class=\'num\'>' + it.n + '</span><p class=\'stem\'>' + esc(it.text) + '</p></div>' +
      (it.hint ? '<p class=\'hint\'>' + esc(it.hint) + '</p>' : '') +
      '<button type=\'button\' class=\'say\' data-say=\'' + it.n + '\'>소리로 듣기</button>' +
      '<fieldset><legend class=\'sr\'>' + it.n + '번 응답</legend>' +
        '<div class=\'scale\'>' +
          scale.map(function (label, idx) { return optionHTML(k, String(idx + 1), label, String(idx + 1), cur === idx + 1); }).join('') +
        '</div>' +
        (sec.exceptions.length ? '<div class=\'exc\'><span class=\'exc-title\'>번호로 답하기 어려울 때</span>' +
          sec.exceptions.map(function (ex) { return optionHTML(k, ex, S.exceptions[ex], '', cur === ex); }).join('') +
        '</div>' : '') +
      '</fieldset>' +
      '<p class=\'missing-msg\'>아직 답하지 않은 문항입니다.</p>' +
      '<button type=\'button\' class=\'linkbtn clear\' data-clear=\'' + it.n + '\'' + (cur === undefined ? ' hidden' : '') + '>선택 지우기</button>' +
      '</article>';
  }

  function filterHTML(sec) {
    const lack = showGaps && !state.helpNeed;
    return '<div class=\'filter' + (lack ? ' missing' : '') + '\' id=\'item-help_need\'>' +
      '<fieldset style=\'margin-top:0\'><legend>' + esc(sec.filter.question) + '</legend>' +
      '<div class=\'scale\' style=\'margin-top:0.8rem\'>' +
        sec.filter.options.map(function (op) { return optionHTML('help_need', op.value, op.text, '', state.helpNeed === op.value); }).join('') +
      '</div></fieldset>' +
      '<p class=\'missing-msg\'>아직 답하지 않은 물음입니다.</p></div>';
  }

  function sectionHTML(sec) {
    const lacking = missingIn(sec);
    let notice = '';
    if (showGaps && lacking.length) {
      notice = '<div class=\'gap-notice\' role=\'alert\'><p>아직 답하지 않은 곳이 ' + lacking.length + '군데 있습니다.</p>' +
        '<div class=\'actions\'>' +
          '<button type=\'button\' class=\'btn primary\' data-act=\'goto-missing\'>답하러 가기</button>' +
          '<button type=\'button\' class=\'btn\' data-act=\'skip\'>건너뛰고 다음으로</button>' +
        '</div></div>';
    }
    let memo = '';
    if (sec.memo) {
      memo = '<div class=\'memo\'><label for=\'memo\'>' + esc(sec.memo.label) + '</label>' +
        '<p class=\'small\' style=\'margin:0.3rem 0 0.6rem\'>' + esc(sec.memo.optional) + '</p>' +
        '<textarea id=\'memo\' maxlength=\'2000\'>' + esc(state.memo) + '</textarea></div>';
    }
    return '<section class=\'sec\' data-part=\'' + sec.part + '\'>' +
      '<h2 tabindex=\'-1\'>' + esc(sec.label + '. ' + sec.title) + '</h2>' +
      (sec.filter ? filterHTML(sec) : '') +
      '<p class=\'lead\'' + (sec.filter ? ' style=\'margin-top:1.2rem\'' : '') + '>' + esc(sec.lead) + '</p>' +
      (sec.note ? '<p class=\'note\'>' + esc(sec.note) + '</p>' : '') +
      sec.items.map(function (it) { return itemHTML(sec, it); }).join('') +
      memo + notice +
      '<div class=\'actions\'>' +
        '<button type=\'button\' class=\'btn\' data-act=\'prev\'>이전</button>' +
        '<button type=\'button\' class=\'btn primary grow\' data-act=\'next\'>다음</button>' +
      '</div></section>';
  }

  function reviewHTML() {
    const lackTotal = TOTAL - answeredCount();
    const rows = S.sections.map(function (sec) {
      const done = sec.items.filter(function (it) { return isAnswered(it.n); }).length;
      const lack = sec.items.length - done;
      return '<li><div class=\'left\'>' + esc(sec.label + '. ' + sec.title) +
        '<small' + (lack ? ' class=\'lack\'' : '') + '>' + sec.items.length + '문항 가운데 ' + done + '문항 응답' +
        (lack ? ', ' + lack + '문항 남음' : '') + '</small></div>' +
        '<button type=\'button\' class=\'linkbtn\' data-goto=\'sec:' + sec.id + '\'>' + (lack ? '답하러 가기' : '고치기') + '</button></li>';
    }).join('');

    let status = '';
    if (sendError) {
      status = '<p class=\'status err\' role=\'alert\'>' + esc(sendError) + '</p>' +
        '<button type=\'button\' class=\'linkbtn\' data-act=\'download\'>응답을 파일로 저장해 두기</button>';
    }

    return '<section class=\'sec\'>' +
      '<h2 tabindex=\'-1\'>' + (lackTotal ? '답하지 않은 문항이 ' + lackTotal + '개 있습니다.' : '33문항에 모두 답하셨습니다.') + '</h2>' +
      '<p class=\'lead\'>' + (lackTotal
        ? '남은 문항에 답하거나 이대로 보낼 수 있습니다. 보낸 뒤에는 고칠 수 없습니다.'
        : '고칠 곳이 없으면 응답을 보내 주세요. 보낸 뒤에는 고칠 수 없습니다.') + '</p>' +
      '<ul class=\'recap\'><li><div class=\'left\'>기본 정보</div><button type=\'button\' class=\'linkbtn\' data-goto=\'info\'>고치기</button></li>' + rows + '</ul>' +
      '<label class=\'check\'><input type=\'checkbox\' id=\'proxy\'' + (state.proxyRead ? ' checked' : '') + '>' +
        '<span>다른 사람이 문항을 읽어 주었습니다.</span></label>' +
      status +
      '<div class=\'actions\'>' +
        '<button type=\'button\' class=\'btn\' data-act=\'prev\'>이전</button>' +
        '<button type=\'button\' class=\'btn primary grow\' data-act=\'send\'' + (sending ? ' disabled' : '') + '>' +
          (sending ? '응답을 보내는 중입니다' : '응답 보내기') + '</button>' +
      '</div></section>';
  }

  function doneHTML() {
    const sent = state.sent;
    let demo = '';
    if (sent && !sent.live) {
      demo = '<div class=\'demo\'><p><strong>연습 화면이라 응답을 저장하지 않았습니다.</strong></p>' +
        '<div class=\'actions\'><button type=\'button\' class=\'btn\' data-act=\'reset\'>처음부터 다시 해 보기</button></div></div>';
    }
    return '<section class=\'hero\'>' +
      '<h1 tabindex=\'-1\'>' + (demo ? '연습을 마쳤습니다.' : '응답을 보냈습니다. 고맙습니다.') + '</h1>' +
      (demo ? '' : '<p class=\'lead\'>보내 주신 응답은 성인 수학클리닉이 설명과 연습의 방향을 정하는 데 쓰입니다. 이 창은 닫으셔도 됩니다.</p>') +
      demo + '</section>';
  }

  function render(opts) {
    const step = currentStep();
    let html = '';
    if (step === 'welcome') { html = welcomeHTML(); }
    else if (step === 'info') { html = infoHTML(); }
    else if (step.indexOf('part:') === 0) { html = partHTML(partOf(step.slice(5))); }
    else if (step.indexOf('sec:') === 0) { html = sectionHTML(sectionOf(step.slice(4))); }
    else if (step === 'review') { html = reviewHTML(); }
    else { html = doneHTML(); }
    app.innerHTML = html;
    renderTop();
    if (!opts || !opts.keepScroll) {
      window.scrollTo(0, 0);
      const head = app.querySelector('h1, h2');
      if (head) { head.focus({ preventScroll: true }); }
    }
  }

  function go(index) {
    stopSpeaking();
    showGaps = false;
    sendError = '';
    state.step = Math.max(0, Math.min(STEPS.length - 1, index));
    saveState();
    render();
  }

  /* ---------- 읽어 주기 ---------- */

  const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  if (!canSpeak) { document.documentElement.classList.add('no-tts'); }

  function stopSpeaking() {
    if (canSpeak) { window.speechSynthesis.cancel(); }
  }

  function speak(n) {
    if (!canSpeak) { return; }
    const found = ALL_ITEMS.find(function (x) { return x.item.n === n; });
    if (!found) { return; }
    stopSpeaking();
    const scale = S.scales[found.sec.scale];
    const text = n + '번. ' + found.item.text + ' ' + (found.item.hint || '') + ' ' +
      scale.map(function (label, idx) { return (idx + 1) + '번 ' + label + '.'; }).join(' ');
    const utter = new window.SpeechSynthesisUtterance(text);
    utter.lang = 'ko-KR';
    utter.rate = 0.9;
    window.speechSynthesis.speak(utter);
    state.tts = true;
    saveState();
  }

  /* ---------- 보내기 ---------- */

  function buildPayload() {
    const now = new Date();
    const started = state.startedAt ? new Date(state.startedAt) : null;
    return {
      id: state.submissionId,
      name: state.name.trim(),
      gender: state.basics.gender,
      age_group: state.basics.age_group,
      education: state.basics.education,
      consent_version: state.consentVersion,
      form_version: S.version,
      started_at: started ? started.toISOString() : null,
      submitted_at: now.toISOString(),
      duration_sec: started ? Math.round((now - started) / 1000) : null,
      consent: Boolean(state.consent),
      proxy_read: Boolean(state.proxyRead),
      help_need: state.helpNeed,
      memo: state.memo ? state.memo.trim() : null,
      answers: Object.assign({}, state.answers),
      client: { font_step: Number(state.fs), used_read_aloud: Boolean(state.tts) }
    };
  }

  function download(payload) {
    try {
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'survey-response-' + payload.submitted_at.slice(0, 19).replace(/[:T]/g, '-') + '.json';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    } catch (err) { /* 내려받기를 막는 환경에서는 화면의 내용을 복사해 씁니다. */ }
  }

  async function send() {
    if (sending) { return; }
    if (basicsMissing().length) { state.step = STEPS.indexOf('info'); state.afterInfo = STEPS.indexOf('review'); showGaps = true; render(); return; }
    if (!state.submissionId) { state.submissionId = newId(); saveState(); }
    const payload = buildPayload();
    if (!LIVE) {
      state.sent = { live: false };
      go(STEPS.indexOf('done'));
      return;
    }
    sending = true;
    sendError = '';
    render({ keepScroll: true });
    try {
      const res = await rpc('adult_survey_submit', { p: payload });
      if (!res.ok) {
        const body = await res.json().catch(function () { return {}; });
        const why = {
          closed: '설문이 마감되어 응답을 보낼 수 없습니다.',
          consent_changed: '참여 안내가 바뀌었습니다. 이 화면을 새로 고친 뒤 안내를 다시 읽고 동의해 주세요. 답하신 내용은 남아 있습니다.',
          busy: '지금 응답이 몰려 있습니다. 몇 분 뒤 다시 보내 주세요.'
        }[body.message];
        const e = new Error(why || '응답을 저장하지 못했습니다. 잠시 뒤 다시 보내 주세요.');
        e.known = true;
        throw e;
      }
      sending = false;
      const keepFs = state.fs;
      state = freshState();
      state.fs = keepFs;
      state.sent = { live: true };
      state.step = STEPS.indexOf('done');
      clearStore();
      render();
    } catch (err) {
      sending = false;
      sendError = err && err.known ? err.message : '응답을 보내지 못했습니다. 인터넷 연결을 확인한 뒤 다시 보내 주세요.';
      render({ keepScroll: true });
    }
  }

  /* ---------- 입력 처리 ---------- */

  function refreshItem(name) {
    const box = document.getElementById('item-' + name);
    if (!box) { return; }
    box.querySelectorAll('.opt').forEach(function (label) {
      label.classList.toggle('on', label.querySelector('input').checked);
    });
    box.classList.remove('missing');
    const clear = box.querySelector('.clear');
    if (clear) { clear.hidden = state.answers[name] === undefined; }
  }

  app.addEventListener('change', function (ev) {
    const el = ev.target;
    if (el.type === 'radio') {
      if (el.name === 'help_need') {
        state.helpNeed = el.value;
      } else if (BASICS.some(function (b) { return b.id === el.name; })) {
        state.basics[el.name] = el.value;
      } else {
        state.answers[el.name] = /^[1-5]$/.test(el.value) ? Number(el.value) : el.value;
      }
      saveState();
      refreshItem(el.name);
      renderTop();
      return;
    }
    if (el.id === 'consent') {
      state.consent = el.checked;
      saveState();
      const start = app.querySelector('[data-act=start]');
      if (start) { start.disabled = !el.checked; }
      return;
    }
    if (el.id === 'proxy') { state.proxyRead = el.checked; saveState(); }
  });

  app.addEventListener('input', function (ev) {
    const el = ev.target;
    if (el.id === 'memo') { state.memo = el.value; saveState(); }
    if (el.id === 'name') { state.name = el.value; if (el.value.trim()) { document.getElementById('item-name').classList.remove('missing'); } }
  });

  app.addEventListener('click', function (ev) {
    const el = ev.target.closest('button');
    if (!el) { return; }

    if (el.dataset.say) { speak(Number(el.dataset.say)); return; }

    if (el.dataset.clear) {
      const name = key(el.dataset.clear);
      delete state.answers[name];
      saveState();
      const box = document.getElementById('item-' + name);
      box.querySelectorAll('input').forEach(function (input) { input.checked = false; });
      refreshItem(name);
      renderTop();
      return;
    }

    if (el.dataset.goto) { if (el.dataset.goto === 'info') { state.afterInfo = state.step; } go(STEPS.indexOf(el.dataset.goto)); return; }

    const act = el.dataset.act;
    if (act === 'start') {
      if (!state.startedAt) { state.startedAt = new Date().toISOString(); }
      const target = state.resumeAt > 0 && state.resumeAt < STEPS.indexOf('done') ? state.resumeAt : 1;
      state.resumeAt = 0;
      const infoStep = STEPS.indexOf('info');
      if (target > infoStep && basicsMissing().length) { state.afterInfo = target; go(infoStep); } else { go(target); }
    } else if (act === 'reset') {
      const keepFs = state.fs;
      clearStore();
      state = freshState();
      state.fs = keepFs;
      state.consentVersion = info ? info.consent_version : null;
      go(0);
    } else if (act === 'prev') {
      go(state.step - 1);
    } else if (act === 'next') {
      const step = currentStep();
      if (step === 'info') {
        if (basicsMissing().length) {
          showGaps = true;
          render({ keepScroll: true });
          const lackBox = app.querySelector('.missing');
          lackBox.scrollIntoView({ block: 'center' });
          lackBox.querySelector('input').focus({ preventScroll: true });
          return;
        }
        const after = state.afterInfo;
        state.afterInfo = 0;
        go(after > state.step ? after : state.step + 1);
        return;
      }
      if (step.indexOf('sec:') === 0) {
        const sec = sectionOf(step.slice(4));
        if (missingIn(sec).length && !showGaps) {
          showGaps = true;
          render({ keepScroll: true });
          const notice = app.querySelector('.gap-notice');
          if (notice) { notice.scrollIntoView({ block: 'center' }); }
          return;
        }
      }
      go(state.step + 1);
    } else if (act === 'skip') {
      go(state.step + 1);
    } else if (act === 'goto-missing') {
      const first = app.querySelector('.missing');
      if (first) {
        first.scrollIntoView({ block: 'center' });
        const input = first.querySelector('input');
        if (input) { input.focus({ preventScroll: true }); }
      }
    } else if (act === 'reload') {
      loadInfo();
    } else if (act === 'send') {
      send();
    } else if (act === 'download') {
      download(buildPayload());
    }
  });

  document.querySelectorAll('.fs button').forEach(function (btn) {
    btn.addEventListener('click', function () {
      state.fs = btn.dataset.fs;
      saveState();
      renderTop();
    });
  });

  /* 다시 들어오면 시작 화면을 먼저 보여 주고, 이어서 답하기를 누르면 멈춘 화면으로 돌아갑니다. */
  if (state.sent) { state = freshState(); clearStore(); }
  if (state.step > 0) { state.resumeAt = state.step; state.step = 0; }
  render();
  loadInfo();
})();
