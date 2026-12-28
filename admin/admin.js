/* 설문 관리자 화면. 자료는 데이터베이스의 권한 규칙이 관리자에게만 내줍니다. */
(function () {
  'use strict';
  const S = window.SURVEY, C = window.SURVEY_CONFIG, B = window.SURVEY_BASICS, T = window.STATS;
  const DEMO = new URLSearchParams(location.search).has('demo');
  const app = document.getElementById('app'), who = document.getElementById('who'), tip = document.getElementById('tip');
  const db = DEMO ? null : window.supabase.createClient(C.supabaseUrl, C.supabaseKey, { auth: { flowType: 'pkce', storage: window.sessionStorage, storageKey: 'adult-survey-admin' } });
  const DIR = { A: '높을수록 자신감이 높음', B: '높을수록 쓸모를 크게 느낌', C: '높을수록 걱정과 긴장이 큼', D: '높을수록 미루거나 맡기는 일이 잦음', E: '높을수록 준비하고 점검하는 일이 잦음', F: '높을수록 도움을 청하고 활용하는 일이 잦음' };
  const RAMP = ['--s1', '--s2', '--s3', '--s4', '--s5'];
  let rows = [], names = {}, settings = null, tab = 'areas', filter = {}, groupBy = 'gender', showNames = false, msg = '', role = '', members = [], sg = 'gender', dv = 'A', xs = ['B', 'C', 'E'];
  const X = window.ANALYSIS;

  const esc = (v) => String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';');
  const f2 = (v) => v === null ? '–' : v.toFixed(2);
  const label = (id, v) => (B.find((b) => b.id === id).options.find((o) => o[0] === v) || [0, v])[1];
  const when = (t) => new Date(t).toLocaleString('ko-KR', { dateStyle: 'short', timeStyle: 'short' });
  const shown = () => rows.filter((r) => B.every((b) => !filter[b.id] || r[b.id] === filter[b.id]));

  /* ---------- 불러오기 ---------- */
  async function all(table, cols, order) {
    const out = [];
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from(table).select(cols).order(order).range(from, from + 999);
      if (error) throw error;
      out.push(...data);
      if (data.length < 1000) return out;
    }
  }
  async function load() {
    if (DEMO) { if (!settings) demo(); return; }
    const [r, p, s] = await Promise.all([
      all('adult_survey_responses', '*', 'id'), all('adult_survey_persons', '*', 'response_id'),
      db.from('adult_survey_settings').select('*').single()
    ]);
    if (s.error) throw s.error;
    if (role === 'owner') { const m = await db.rpc('adult_survey_members'); if (m.error) throw m.error; members = m.data; }
    rows = r.sort((a, b) => a.created_at < b.created_at ? 1 : -1); settings = s.data; names = {};
    p.forEach((x) => { names[x.response_id] = x.name; });
  }
  function demo() {
    role = 'owner'; members = [{ user_id: '1', email: 'sample-teacher@example.com', role: 'pending', since: new Date().toISOString() }, { user_id: '2', email: 'owner@example.com', role: 'owner', since: new Date().toISOString() }];
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const pick = (b) => b.options[Math.floor(rnd() * (b.options.length - 1))][0];
    settings = { is_open: false, consent_text: '(보기용 안내문)', contact: '', consent_version: 1 };
    for (let i = 0; i < 48; i += 1) {
      const answers = {}, base = rnd() * 2;
      S.sections.forEach((sec) => sec.items.forEach((it) => { answers['q' + it.n] = rnd() < 0.1 && sec.exceptions.length ? sec.exceptions[Math.floor(rnd() * sec.exceptions.length)] : Math.max(1, Math.min(5, Math.round(1 + base + rnd() * 2.2))); }));
      const id = 'demo-' + i; names[id] = '보기 ' + (i + 1);
      rows.push({ id, created_at: new Date(Date.now() - i * 9e6).toISOString(), form_version: S.version, consent_version: 1, duration_sec: 400 + Math.round(rnd() * 900), gender: pick(B[0]), age_group: pick(B[1]), education: pick(B[2]), proxy_read: rnd() < 0.1, help_need: ['had_helper', 'no_helper', 'no_need'][Math.floor(rnd() * 3)], memo: i % 9 ? null : '19번. 금액이 적어서 그냥 넘어갔습니다.', answers });
    }
  }

  /* ---------- 화면 ---------- */
  function login(text) {
    who.innerHTML = '';
    app.innerHTML = '<section class="card"><h2>관리자 로그인</h2><p class="sub">구글로 로그인하면 관리자 신청이 됩니다. 승인받은 계정만 응답을 볼 수 있습니다.</p>' + (text ? '<p class="err">' + esc(text) + '</p>' : '') +
      '<p style="margin-top:1rem"><button class="btn primary" data-act="login">구글로 로그인</button></p></section>';
  }
  function draw() {
    const list = shown(), week = rows.filter((r) => Date.now() - new Date(r.created_at) < 6048e5).length;
    const med = T.median(list.map((r) => r.duration_sec).filter((x) => x !== null));
    const opened = settings.is_open;
    app.innerHTML = (DEMO ? '<p class="card warn"><strong>보기용 화면입니다.</strong> 아래 숫자는 모두 꾸며 낸 자료이며 실제 응답이 아닙니다.</p>' : '') +
      '<section class="card row sp"><div><p class="state' + (opened ? ' on' : '') + '">' + (opened ? '응답을 받고 있습니다' : '응답을 받지 않고 있습니다') + '</p>' +
      '<p class="sub">설문 주소 ' + esc(location.host) + '</p></div><div class="row"><button class="btn" data-act="refresh">새로 고침</button><button class="btn ' + (opened ? 'danger' : 'primary') + '" data-act="toggle">' + (opened ? '응답 받기 멈추기' : '응답 받기 시작') + '</button></div></section>' +
      (msg ? '<p class="card warn" role="alert">' + esc(msg) + '</p>' : '') +
      '<div class="tabs" role="tablist">' + [['areas', '영역별 결과'], ['items', '문항별 결과'], ['stats', '통계 분석'], ['memo', '적어 준 글'], ['people', '응답 목록'], ['set', '안내문 설정']].concat(role === 'owner' ? [['members', '관리자 승인' + (members.some((m) => m.role === 'pending') ? ' (' + members.filter((m) => m.role === 'pending').length + ')' : '')]] : []).map((t) => '<button role="tab" aria-selected="' + (tab === t[0]) + '" data-tab="' + t[0] + '">' + t[1] + '</button>').join('') + '</div>' +
      (tab === 'set' ? setHTML() : tab === 'members' ? membersHTML() :
        '<section class="card row">' + B.map((b) => '<label class="f">' + b.label + ' <select data-filter="' + b.id + '"><option value="">전체</option>' + b.options.map((o) => '<option value="' + o[0] + '"' + (filter[b.id] === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select></label>').join('') +
        '<button class="btn" data-act="csv"' + (list.length ? '' : ' disabled') + '>엑셀용 파일 받기(이름 제외)</button></section>' +
        '<div class="tiles">' + [['고른 응답', list.length + '명'], ['최근 7일(전체)', week + '명'], ['걸린 시간(가운데 값)', med === null ? '–' : Math.round(med / 60) + '분']].map((t) => '<div class="card">' + t[0] + '<b>' + t[1] + '</b></div>').join('') + '</div>' +
        (list.length ? { areas: areasHTML, items: itemsHTML, stats: statsHTML, memo: memoHTML, people: peopleHTML }[tab](list) : '<p class="card">' + (rows.length ? '고른 조건에 맞는 응답이 없습니다.' : '아직 들어온 응답이 없습니다.') + '</p>'));
  }
  function areasHTML(list) {
    const res = S.sections.map((sec) => ({ sec, d: T.area(list, sec), a: T.alpha(list, sec) }));
    const g = B.find((b) => b.id === groupBy);
    return '<section class="card"><h2>여섯 영역 평균</h2><p class="sub">1~5점입니다. 번호로 답한 문항만 넣었습니다. 영역마다 점수의 뜻이 달라 합친 총점은 내지 않습니다.</p><div class="bars">' +
      res.map((x) => '<div class="bar" data-tip="평균 ' + f2(x.d.mean) + ', 표준편차 ' + f2(x.d.sd) + ', ' + x.d.n + '명" tabindex="0"><div><strong>' + esc(x.sec.title) + '</strong><small>' + DIR[x.sec.id] + '</small></div><div class="track">' + (x.d.mean === null ? '' : '<i style="width:' + ((x.d.mean - 1) / 4 * 100) + '%"></i>') + '</div><b>' + f2(x.d.mean) + '</b></div>').join('') +
      '</div><div class="axis"><span></span><div><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span></div><span></span></div>' +
      '<details><summary>표로 보기(표준편차·신뢰도)</summary><p class="sub">신뢰도(크론바흐 알파)는 같은 영역 문항들이 서로 비슷한 것을 재는 정도입니다. 그 영역에 모두 번호로 답한 사람만으로 계산하며, 사람이 적으면 믿기 어렵습니다.</p><div class="scroll"><table><tr><th>영역</th><th class="n">평균</th><th class="n">표준편차</th><th class="n">사람 수</th><th class="n">신뢰도</th><th class="n">신뢰도 계산에 쓴 사람</th></tr>' +
      res.map((x) => '<tr><td>' + esc(x.sec.title) + '</td><td class="n">' + f2(x.d.mean) + '</td><td class="n">' + f2(x.d.sd) + '</td><td class="n">' + x.d.n + '</td><td class="n">' + f2(x.a.value) + '</td><td class="n">' + x.a.n + '</td></tr>').join('') + '</table></div></details></section>' +
      '<section class="card"><div class="row sp"><h2>집단별 비교</h2><label class="f">나누는 기준 <select data-group>' + B.map((b) => '<option value="' + b.id + '"' + (b.id === groupBy ? ' selected' : '') + '>' + b.label + '</option>').join('') + '</select></label></div>' +
      '<p class="sub">칸마다 평균(표준편차)입니다. 10명이 안 되는 집단은 흐리게 보입니다. 차이가 우연인지는 따로 통계 검정이 필요합니다.</p><div class="scroll"><table><tr><th>' + g.label + '</th><th class="n">사람 수</th>' + S.sections.map((s) => '<th class="n">' + esc(s.short) + '</th>').join('') + '</tr>' +
      g.options.map((o) => { const sub = list.filter((r) => r[g.id] === o[0]); return sub.length ? '<tr' + (sub.length < 10 ? ' class="few"' : '') + '><td>' + o[1] + '</td><td class="n">' + sub.length + '</td>' + S.sections.map((s) => { const d = T.area(sub, s); return '<td class="n">' + f2(d.mean) + ' (' + f2(d.sd) + ')</td>'; }).join('') + '</tr>' : ''; }).join('') + '</table></div></section>';
  }
  function itemsHTML(list) {
    const help = S.sections.find((s) => s.filter).filter;
    return S.sections.map((sec) => {
      const labels = S.scales[sec.scale], keys = ['1', '2', '3', '4', '5'];
      return '<section class="card"><h2>' + esc(sec.title) + '</h2><div class="legend">' + labels.map((l, i) => '<span><i style="background:var(' + RAMP[i] + ')"></i>' + (i + 1) + ' ' + esc(l) + '</span>').join('') + '<span><i style="background:var(--none)"></i>번호 아닌 응답·빈칸</span></div>' +
        (sec.filter ? '<div class="item"><strong>' + esc(help.question) + '</strong><p class="sub">' + help.options.map((o) => esc(o.text) + ' ' + list.filter((r) => r.help_need === o.value).length + '명').join(' · ') + ' · 빈칸 ' + list.filter((r) => !r.help_need).length + '명</p></div>' : '') +
        sec.items.map((it) => {
          const d = T.dist(list, it.n), m = T.desc(list.map((r) => T.num(r, it.n)).filter((x) => x !== null));
          const rest = list.length - m.n, others = sec.exceptions.concat('blank').filter((k) => d[k]).map((k) => (S.exceptions[k] || '빈칸') + ' ' + d[k] + '명').join(', ');
          const seg = (n, color, t) => n ? '<i style="flex:' + n + ';background:var(' + color + ')" data-tip="' + esc(t + ' ' + n + '명 (' + Math.round(n / list.length * 100) + '%)') + '"></i>' : '';
          return '<div class="item"><strong>' + it.n + '. ' + esc(it.text) + '</strong><div class="stack">' + keys.map((k, i) => seg(d[k], RAMP[i], labels[i])).join('') + seg(rest, '--none', '번호 아닌 응답·빈칸') + '</div>' +
            '<p class="sub">평균 ' + f2(m.mean) + ' (표준편차 ' + f2(m.sd) + ', ' + m.n + '명) · ' + keys.map((k) => k + '번 ' + (d[k] || 0)).join(', ') + (others ? ' · ' + others : '') + '</p></div>';
        }).join('') + '</section>';
    }).join('');
  }
  function memoHTML(list) {
    const m = list.filter((r) => r.memo);
    return '<section class="card"><h2>미루거나 맡긴 이유</h2><p class="sub">' + m.length + '명이 적었습니다. 이름이나 사는 곳이 적혀 있으면 연구 자료로 옮길 때 지워 주세요.</p>' + m.map((r) => '<div class="item"><p style="white-space:pre-line">' + esc(r.memo) + '</p><p class="sub">' + label('gender', r.gender) + ' · ' + label('age_group', r.age_group) + ' · ' + when(r.created_at) + '</p></div>').join('') + '</section>';
  }
  function peopleHTML(list) {
    return '<section class="card"><div class="row sp"><h2>응답 목록</h2><button class="btn" data-act="names">' + (showNames ? '이름 가리기' : '이름 보기') + '</button></div><p class="sub">삭제 요청이 오면 이름으로 찾아 지울 수 있습니다. 지우면 되돌릴 수 없습니다.</p><div class="scroll"><table><tr><th>받은 때</th><th>이름</th><th>성별</th><th>연령대</th><th>최종 학력</th><th class="n">번호로 답한 문항</th><th></th></tr>' +
      list.map((r) => '<tr><td>' + when(r.created_at) + '</td><td>' + (showNames ? esc(names[r.id]) : '●●●') + '</td><td>' + label('gender', r.gender) + '</td><td>' + label('age_group', r.age_group) + '</td><td>' + label('education', r.education) + '</td><td class="n">' + Object.values(r.answers).filter((v) => typeof v === 'number').length + '/33</td><td><button class="btn danger s" data-del="' + esc(r.id) + '">삭제</button></td></tr>').join('') + '</table></div></section>';
  }
  function setHTML() {
    return '<section class="card"><h2>참여 안내문</h2><p class="sub">설문 첫 화면에 그대로 보입니다. IRB(연구윤리 심의) 승인 문구가 있으면 바꿔 넣으세요. 대괄호 [ ]로 표시한 빈자리가 남아 있으면 응답 받기를 시작할 수 없습니다. 응답마다 그때의 안내문이 함께 저장됩니다.</p>' +
      '<p style="margin-top:.8rem"><label class="f" for="ct">안내문</label><textarea id="ct" maxlength="8000">' + esc(settings.consent_text) + '</textarea></p><p style="margin-top:.8rem"><label class="f" for="cc">문의처(전화나 이메일)</label><input class="w" type="text" id="cc" maxlength="200" value="' + esc(settings.contact) + '"></p>' +
      '<p style="margin-top:1rem"><button class="btn primary" data-act="save">저장하기</button></p></section>';
  }

  function membersHTML() {
    const name = { pending: '승인 기다림', admin: '관리자', owner: '주인' };
    return '<section class="card"><h2>관리자 승인</h2><p class="sub">구글로 로그인한 사람은 여기에 자동으로 올라옵니다. 승인하면 응답자의 이름과 답변을 보고, 응답을 지우고, 안내문을 바꿀 수 있습니다. 아는 사람의 메일 주소인지 확인한 뒤 승인해 주세요.</p><div class="scroll"><table><tr><th>구글 계정</th><th>상태</th><th>날짜</th><th></th></tr>' +
      members.map((m) => '<tr><td>' + esc(m.email) + '</td><td>' + name[m.role] + '</td><td>' + when(m.since) + '</td><td>' + (m.role === 'pending' ? '<button class="btn primary s" data-member="' + esc(m.user_id) + '" data-ok="1">승인</button> ' : '') + (m.role === 'owner' ? '' : '<button class="btn danger s" data-member="' + esc(m.user_id) + '">' + (m.role === 'pending' ? '거절' : '관리자에서 빼기') + '</button>') + '</td></tr>').join('') + '</table></div></section>';
  }

  /* ---------- 통계 분석 ---------- */
  const pv = (p) => p === null || p === undefined || Number.isNaN(p) ? '–' : p < 0.001 ? '<.001' : p.toFixed(3).replace(/^0/, '');
  const star = (p) => p < 0.001 ? '***' : p < 0.01 ? '**' : p < 0.05 ? '*' : '';
  const table = (id, head, body) => '<div class="scroll"><table id="' + id + '"><tr>' + head.map((h, i) => '<th' + (i ? ' class="n"' : '') + '>' + h + '</th>').join('') + '</tr>' + body.map((r) => '<tr>' + r.map((c, i) => '<td' + (i ? ' class="n"' : '') + '>' + c + '</td>').join('') + '</tr>').join('') + '</table></div><p style="margin-top:.6rem"><button class="btn s" data-table="' + id + '">이 표를 엑셀용 파일로 받기</button></p>';
  const size = (v, cuts) => v < cuts[0] ? '아주 작은' : v < cuts[1] ? '작은' : v < cuts[2] ? '중간' : '큰';
  const secOf = (id) => S.sections.find((s) => s.id === id);
  const scoresOf = (list, sec) => list.map((r) => T.score(r, sec).mean).filter((v) => v !== null);
  function groupTests(list) {
    const b = B.find((x) => x.id === sg), all = b.options.filter((o) => o[0] !== 'no_answer').map((o) => ({ label: o[1], rows: list.filter((r) => r[sg] === o[0]) })).filter((g) => g.rows.length);
    const notes = [], pairs = [];
    const body = S.sections.map((sec) => {
      const gs = all.map((g) => ({ label: g.label, v: scoresOf(g.rows, sec) })).filter((g) => g.v.length >= 5);
      if (gs.length < 2) return [esc(sec.title), '–', '–', '–', '–', '–'];
      const w = gs.length === 2 ? X.welchT(gs[0].v, gs[1].v) : X.welchF(gs.map((g) => g.v)), k = X.kruskal(gs.map((g) => g.v));
      if (!w) return [esc(sec.title), gs.length, '–', '–', '–', k ? pv(k.p) : '–'];
      const eff = gs.length === 2 ? Math.abs(w.d) : w.eta2, word = gs.length === 2 ? size(eff, [0.2, 0.5, 0.8]) : size(eff, [0.01, 0.06, 0.14]);
      if (w.p < 0.05) {
        const top = gs.slice().sort((x, y) => X.describe(y.v).mean - X.describe(x.v).mean);
        notes.push('「' + esc(sec.title) + '」 점수는 집단에 따라 차이가 있었습니다(' + top[0].label + '이(가) 가장 높고 ' + top[top.length - 1].label + '이(가) 가장 낮음, ' + word + ' 크기의 차이).');
        if (gs.length > 2) { const ps = []; gs.forEach((g, i) => gs.slice(i + 1).forEach((h) => { const r = X.welchT(g.v, h.v); if (r) ps.push({ s: sec.title, a: g, b: h, r }); })); X.holm(ps.map((q) => q.r.p)).forEach((q, i) => { ps[i].adj = q; }); pairs.push(...ps); }
      }
      return [esc(sec.title), gs.length, gs.length === 2 ? 't(' + w.df.toFixed(1) + ') = ' + f2(w.t) : 'F(' + w.df1 + ', ' + w.df2.toFixed(1) + ') = ' + f2(w.F), pv(w.p) + star(w.p), (gs.length === 2 ? 'd = ' + f2(w.d) : 'η² = ' + f2(w.eta2)) + ' (' + word + ')', k ? pv(k.p) + star(k.p) : '–'];
    });
    return '<section class="card"><div class="row sp"><h2>집단 차이 검정</h2><label class="f">나누는 기준 <select data-sg>' + B.map((o) => '<option value="' + o.id + '"' + (o.id === sg ? ' selected' : '') + '>' + o.label + '</option>').join('') + '</select></label></div>' +
      '<p class="sub">두 집단이면 웰치 t 검정, 셋 이상이면 웰치 분산분석입니다(집단마다 흩어진 정도가 달라도 쓸 수 있는 방법). 5명이 안 되는 집단과 「답하지 않음」은 뺍니다.</p>' + table('st-group', ['영역', '견준 집단 수', '검정값', 'p', '차이의 크기', '순위 검정 p'], body) +
      '<p class="note">' + (notes.join('<br>') || '이 기준으로는 통계적으로 뚜렷한 차이가 나온 영역이 없습니다. 차이가 없다는 증거는 아니며, 사람이 적어서일 수도 있습니다.') + '</p>' +
      (pairs.length ? '<details open><summary>어느 집단끼리 다른가(사후 비교, 홀름 보정)</summary>' + table('st-pair', ['영역', '집단', '평균 차이', 't', '보정한 p'], pairs.map((q) => [esc(q.s), q.a.label + ' – ' + q.b.label, f2(X.describe(q.a.v).mean - X.describe(q.b.v).mean), f2(q.r.t), pv(q.adj) + star(q.adj)])) + '</details>' : '') +
      '<p class="sub">순위 검정(크러스컬-월리스)은 점수가 한쪽으로 몰렸거나 사람이 적을 때 함께 봅니다. 여섯 영역을 한꺼번에 검정하므로 우연히 하나쯤 p가 .05보다 작게 나올 수 있습니다.</p></section>';
  }
  function statsHTML(list) {
    const sc = S.sections.map((sec) => list.map((r) => T.score(r, sec).mean)), g = B.find((x) => x.id === sg);
    const desc = table('st-desc', ['영역', '사람 수', '평균', '표준편차', '최솟값', '최댓값', '왜도', '첨도'], S.sections.map((sec) => { const d = X.describe(scoresOf(list, sec)); return [esc(sec.title), d.n].concat(['mean', 'sd', 'min', 'max', 'skew', 'kurt'].map((k) => f2(d[k] === undefined ? null : d[k]))); }));
    const rel = S.sections.map((sec) => {
      const full = list.filter((r) => sec.items.every((i) => T.num(r, i.n) !== null)), a = T.alpha(list, sec);
      return sec.items.map((it, j) => { const rest = sec.items.filter((i) => i !== it), c = X.pearson(full.map((r) => T.num(r, it.n)), full.map((r) => rest.reduce((s, i) => s + T.num(r, i.n), 0))), del = T.alpha(full, { items: rest }); return [(j ? '' : esc(sec.title)), j ? '' : f2(a.value), j ? '' : a.n, it.n + '번', c ? f2(c.r) : '–', f2(del.value)]; });
    });
    const corr = S.sections.map((s, i) => [esc(s.title)].concat(S.sections.map((_, j) => { if (j > i) return ''; if (i === j) return '1'; const ok = sc[i].map((v, k) => [v, sc[j][k]]).filter((q) => q[0] !== null && q[1] !== null), r = X.pearson(ok.map((q) => q[0]), ok.map((q) => q[1])); return r ? '<span data-tip="p ' + pv(r.p) + ', ' + r.n + '명">' + f2(r.r) + star(r.p) + '</span>' : '–'; })));
    const px = xs.filter((id) => id !== dv), full = list.map((r) => ({ y: T.score(r, secOf(dv)).mean, x: px.map((id) => T.score(r, secOf(id)).mean) })).filter((q) => q.y !== null && q.x.every((v) => v !== null)), m = px.length ? X.ols(full.map((q) => q.x), full.map((q) => q.y)) : null;
    const help = S.sections.find((s) => s.filter).filter, opts = g.options.filter((o) => o[0] !== 'no_answer'), tb = opts.map((o) => help.options.map((h) => list.filter((r) => r[sg] === o[0] && r.help_need === h.value).length)), c2 = X.chi2(tb);
    return (list.length < 30 ? '<p class="card warn"><strong>지금 고른 응답은 ' + list.length + '명입니다.</strong> 30명이 안 되면 결과가 크게 흔들릴 수 있으니 참고로만 봐 주세요.</p>' : '') +
      '<section class="card"><h2>읽는 법</h2><p class="sub">p는 실제로는 차이나 관계가 없을 때 이만한 결과가 우연히 나올 확률입니다. 보통 .05보다 작으면 뚜렷하다고 봅니다. * p&lt;.05, ** p&lt;.01, *** p&lt;.001. 위에서 고른 성별·연령대·학력 조건이 아래 모든 분석에 적용됩니다.</p></section>' +
      '<section class="card"><h2>기술통계</h2><p class="sub">왜도와 첨도는 점수가 한쪽이나 가운데로 몰린 정도입니다. 0에 가까우면 고르게 퍼진 종 모양입니다.</p>' + desc + '</section>' +
      '<section class="card"><h2>신뢰도 분석</h2><p class="sub">크론바흐 알파는 보통 .70 이상이면 쓸 만하다고 봅니다. 「빼면」 값이 전체보다 크게 높아지는 문항은 다시 살펴볼 만합니다. 영역 문항에 모두 번호로 답한 사람만 씁니다.</p>' + table('st-rel', ['영역', '알파', '사람 수', '문항', '나머지 문항과의 상관', '이 문항을 빼면'], [].concat(...rel)) + '</section>' +
      groupTests(list) +
      '<section class="card"><h2>영역 사이의 상관</h2><p class="sub">피어슨 상관계수입니다. 1에 가까우면 함께 높아지고, -1에 가까우면 한쪽이 높을 때 다른 쪽이 낮습니다. 원인과 결과를 뜻하지는 않습니다.</p>' + table('st-corr', ['영역'].concat(S.sections.map((s) => esc(s.short))), corr) + '</section>' +
      '<section class="card"><h2>회귀분석</h2><p class="sub">여러 영역이 한 영역의 점수를 얼마나 설명하는지 봅니다.</p><div class="row" style="margin-top:.8rem"><label class="f">설명할 영역 <select data-dv>' + S.sections.map((s) => '<option value="' + s.id + '"' + (s.id === dv ? ' selected' : '') + '>' + esc(s.title) + '</option>').join('') + '</select></label></div><div class="row" style="margin-top:.6rem"><strong>쓸 영역</strong>' + S.sections.filter((s) => s.id !== dv).map((s) => '<label><input type="checkbox" data-x="' + s.id + '"' + (xs.includes(s.id) ? ' checked' : '') + '> ' + esc(s.title) + '</label>').join('') + '</div>' +
      (m ? table('st-reg', ['영역', 'B', '표준오차', 'β(표준화)', 't', 'p', 'VIF'], [['(상수)', f2(m.intercept), '', '', '', '', '']].concat(m.coef.map((c, i) => [esc(secOf(px[i]).title), f2(c.b), f2(c.se), f2(c.beta), f2(c.t), pv(c.p) + star(c.p), f2(c.vif)]))) + '<p class="note">고른 영역들이 「' + esc(secOf(dv).title) + '」 점수 차이의 ' + Math.round(m.r2 * 100) + '%를 설명합니다(R² = ' + f2(m.r2) + ', 수정 R² = ' + f2(m.adj) + ', F(' + m.df1 + ', ' + m.df2 + ') = ' + f2(m.F) + ', p ' + pv(m.p) + ', ' + m.n + '명).</p><p class="sub">β의 절댓값이 클수록 설명하는 몫이 큽니다. VIF가 5를 넘으면 고른 영역끼리 너무 비슷하다는 뜻입니다.</p>' : '<p class="note">쓸 영역을 하나 이상 고르거나, 응답이 더 모인 뒤 봐 주세요.</p>') + '</section>' +
      '<section class="card"><h2>교차표: ' + g.label + '와(과) 도움이 필요했던 경험</h2><p class="sub">나누는 기준은 위의 「집단 차이 검정」에서 바꿉니다.</p>' + table('st-cross', [g.label].concat(help.options.map((h) => esc(h.text))), opts.map((o, i) => [o[1]].concat(tb[i])).filter((r) => r.slice(1).some((v) => v))) + (c2 ? '<p class="note">카이제곱(' + c2.df + ') = ' + f2(c2.x) + ', p ' + pv(c2.p) + ', 크라메르 V = ' + f2(c2.v) + ', ' + c2.n + '명' + (c2.low > 0.2 ? '<br>칸에 든 사람이 적어 이 검정 결과는 믿기 어렵습니다.' : '') + '</p>' : '') + '</section>';
  }

  /* ---------- 하는 일 ---------- */
  function save(name, data) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([T.csv(data)], { type: 'text/csv;charset=utf-8' })); a.download = (DEMO ? '보기용-' : '') + name + '-' + new Date().toLocaleDateString('sv-SE') + '.csv'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); }
  function download() {
    const head = ['응답번호', '받은 때', '설문 판', '안내문 판', '성별', '연령대', '최종 학력', '걸린 시간(초)', '읽어 준 사람 있음', '도움 필요 여부', '적어 준 글'].concat(S.sections.map((s) => s.short + ' 평균'), S.sections.map((s) => s.short + ' 답한 문항 수'), Array.from({ length: 33 }, (_, i) => 'q' + (i + 1)));
    const helpText = {}; S.sections.find((s) => s.filter).filter.options.forEach((o) => { helpText[o.value] = o.text; });
    const body = shown().map((r) => [r.id, when(r.created_at), r.form_version, r.consent_version, label('gender', r.gender), label('age_group', r.age_group), label('education', r.education), r.duration_sec, r.proxy_read ? '예' : '아니요', helpText[r.help_need] || '', r.memo]
      .concat(S.sections.map((s) => { const m = T.score(r, s).mean; return m === null ? '' : Number(m.toFixed(3)); }), S.sections.map((s) => T.score(r, s).n), Array.from({ length: 33 }, (_, i) => { const v = r.answers['q' + (i + 1)]; return S.exceptions[v] || v; })));
    save('설문응답', [head].concat(body));
  }
  async function change(patch, done) {
    if (DEMO) { msg = '보기용 화면이라 바꾸지 않았습니다.'; draw(); return; }
    const { data, error } = await db.from('adult_survey_settings').update(patch).eq('id', 1).select().single();
    if (error) { msg = error.code === '23514' ? '안내문에 대괄호 [ ] 빈자리가 남아 있어 응답을 받을 수 없습니다. 「안내문 설정」에서 채워 주세요.' : '바꾸지 못했습니다. 잠시 뒤 다시 해 주세요.'; draw(); return; }
    settings = data; msg = done; draw();
  }
  let arm = null;
  document.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    const act = b.dataset.act;
    if (b.dataset.tab) { tab = b.dataset.tab; msg = ''; draw(); return; }
    if (b.dataset.table) { save('통계표', [...document.querySelectorAll('#' + b.dataset.table + ' tr')].map((r) => [...r.children].map((c) => { const s = c.textContent; return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : s; }))); return; }
    if (b.dataset.member) {
      if (DEMO) { msg = '보기용 화면이라 바꾸지 않았습니다.'; draw(); return; }
      b.disabled = true; const ok = Boolean(b.dataset.ok), { error } = await db.rpc('adult_survey_member_set', { target: b.dataset.member, approve: ok });
      if (error) { msg = '바꾸지 못했습니다. 새로 고침한 뒤 다시 해 주세요.'; draw(); return; }
      const m = members.find((q) => q.user_id === b.dataset.member); if (ok) m.role = 'admin'; else members = members.filter((q) => q !== m);
      msg = m.email + (ok ? ' 계정을 관리자로 승인했습니다.' : ' 계정을 뺐습니다.'); draw(); return;
    }
    if (b.dataset.del) {
      if (arm !== b) { if (arm) arm.textContent = '삭제'; arm = b; b.textContent = '정말 지우기'; return; }
      arm = null; b.disabled = true;
      if (DEMO) { msg = '보기용 화면이라 지우지 않았습니다.'; draw(); return; }
      const { data, error } = await db.from('adult_survey_responses').delete().eq('id', b.dataset.del).select('id');
      if (error || !data.length) msg = '지우지 못했습니다. 다시 해 주세요.'; else { rows = rows.filter((r) => r.id !== b.dataset.del); delete names[b.dataset.del]; msg = '응답 한 건을 지웠습니다.'; }
      draw(); return;
    }
    if (act === 'login') {
      const { error } = await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: location.origin + location.pathname, queryParams: { prompt: 'select_account' } } });
      if (error) login('로그인을 시작하지 못했습니다. 잠시 뒤 다시 해 주세요.');
    }
    if (act === 'logout') { await db.auth.signOut({ scope: 'local' }); rows = []; names = {}; login(); }
    if (act === 'again') { location.reload(); return; }
    if (act === 'refresh') { b.disabled = true; try { await load(); msg = ''; } catch (x) { msg = '새로 불러오지 못했습니다. 인터넷 연결을 확인하거나 다시 로그인해 주세요.'; } draw(); }
    if (act === 'toggle') change({ is_open: !settings.is_open }, settings.is_open ? '응답 받기를 멈췄습니다.' : '응답 받기를 시작했습니다.');
    if (act === 'save') change({ consent_text: document.getElementById('ct').value.trim(), contact: document.getElementById('cc').value.trim() }, '안내문을 저장했습니다.');
    if (act === 'csv') download();
    if (act === 'names') { showNames = !showNames; draw(); }
  });
  document.addEventListener('change', (e) => {
    if (e.target.dataset.filter) { filter[e.target.dataset.filter] = e.target.value; draw(); }
    if (e.target.hasAttribute('data-sg')) { sg = e.target.value; draw(); }
    if (e.target.hasAttribute('data-dv')) { dv = e.target.value; draw(); }
    if (e.target.dataset.x) { xs = S.sections.map((s) => s.id).filter((id) => id === e.target.dataset.x ? e.target.checked : xs.includes(id)); draw(); }
    if (e.target.hasAttribute('data-group')) { groupBy = e.target.value; draw(); }
  });
  const showTip = (e) => {
    const t = e.target.closest && e.target.closest('[data-tip]'); if (!t) { tip.hidden = true; return; }
    tip.textContent = t.dataset.tip; tip.hidden = false; const r = t.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(innerWidth - tip.offsetWidth - 8, e.clientX || r.left)) + 'px'; tip.style.top = Math.max(8, r.top - tip.offsetHeight - 6) + 'px';
  };
  document.addEventListener('pointermove', showTip); document.addEventListener('focusin', showTip);

  (async function start() {
    if (DEMO) { await load(); who.textContent = '보기용'; draw(); return; }
    const failed = /[?&#]error=/.test(location.search + location.hash);
    const { data } = await db.auth.getSession();
    if (!data.session) { login(failed ? '로그인이 끝나지 않았습니다. 다시 해 주세요.' : ''); return; }
    const { data: r, error } = await db.rpc('adult_survey_login');
    if (error) { login('확인하지 못했습니다. 잠시 뒤 다시 해 주세요.'); return; }
    role = r;
    who.innerHTML = '<span class="row">' + esc(data.session.user.email) + ' <button class="btn s" data-act="logout">로그아웃</button></span>';
    if (r !== 'owner' && r !== 'admin') {
      app.innerHTML = '<section class="card"><h2>' + (r === 'pending' ? '승인을 기다리고 있습니다' : '구글 계정으로 로그인해 주세요') + '</h2><p class="sub">' + (r === 'pending' ? '관리자 신청이 전달되었습니다. 설문 주인이 승인하면 결과를 볼 수 있습니다. 승인받은 뒤 아래 단추를 눌러 주세요.' : '로그아웃한 뒤 구글로 다시 로그인해 주세요.') + '</p><p style="margin-top:1rem"><button class="btn primary" data-act="again">다시 확인하기</button></p></section>';
      return;
    }
    try { await load(); draw(); } catch (x) { login('응답을 불러오지 못했습니다. 다시 로그인해 주세요.'); }
  })();
})();
