/* 설문 사이트 설정. 동의 안내문·문의처·응답 받기는 관리자 화면(/admin/)에서 바꿉니다.
   아래 키는 공개용이라 화면에 보여도 됩니다. 응답은 관리자 계정만 읽을 수 있습니다. */
window.SURVEY_CONFIG = {
  supabaseUrl: 'https://zkbniryzkiuaagaronrk.supabase.co',
  supabaseKey: 'sb_publishable_e_A9p4ecJtEPaaQR0q_YTw_wHxNsjhs',
  minutes: null,
  operator: '성인 수학클리닉 다시 수학',
  agree: '안내를 읽었고 설문 참여와 개인정보 수집에 동의합니다.'
};
/* 기본 정보. 값은 저장용, 글자는 화면용입니다. */
window.SURVEY_BASICS = [
  { id: 'gender', label: '성별', options: [['female', '여성'], ['male', '남성'], ['no_answer', '답하지 않음']] },
  { id: 'age_group', label: '연령대', options: [['20s', '20대 이하'], ['30s', '30대'], ['40s', '40대'], ['50s', '50대'], ['60s', '60대'], ['70s', '70대'], ['80plus', '80세 이상'], ['no_answer', '답하지 않음']] },
  { id: 'education', label: '최종 학력', options: [['elementary', '초등학교 졸업 이하'], ['middle', '중학교 졸업'], ['high', '고등학교 졸업'], ['college', '대학교 졸업(전문대 포함)'], ['graduate', '대학원 졸업'], ['no_answer', '답하지 않음']] }
];
