// The hub's game list. To add a game: create games/<id>/index.html and src/games/<id>/, then add an entry here.
// controls: 'camera' | 'keyboard' | 'touch' | 'mouse'. status 'soon' shows the card as not playable yet.
// records: optional, for games with several modes: [{ id, label }] score ids shown on the card (default: the game id).

export const GAMES = [
  {
    id: 'santa-dash',
    title: 'Santa Dash',
    blurb: 'Nhảy, ngồi và nghiêng người thật để ông già Noel vượt người tuyết, nhặt quà và chạy thật xa.',
    genre: 'Chạy vô tận 3D',
    players: '1–2 người',
    controls: ['camera', 'keyboard', 'touch'],
    accent: '#e8473f',
    scoreUnit: 'điểm',
    cover: `
      <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><linearGradient id="sd-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1630"/><stop offset="1" stop-color="#2a4a8a"/></linearGradient></defs>
        <rect width="320" height="180" fill="url(#sd-sky)"/>
        <circle cx="262" cy="40" r="18" fill="#f5f1dc"/>
        <g fill="#fff" opacity=".8"><circle cx="40" cy="30" r="2"/><circle cx="90" cy="55" r="1.6"/><circle cx="150" cy="22" r="2"/><circle cx="205" cy="62" r="1.5"/><circle cx="300" cy="90" r="1.8"/><circle cx="20" cy="85" r="1.5"/></g>
        <path d="M0 130 Q80 105 160 125 T320 118 V180 H0Z" fill="#e8f0ff"/>
        <path d="M120 180 L150 128 H170 L200 180Z" fill="#c9d8f2"/>
        <g transform="translate(62 104)"><rect y="10" width="34" height="26" rx="3" fill="#e8473f"/><rect x="-3" y="3" width="40" height="10" rx="2" fill="#ff6b5e"/><rect x="14" y="3" width="6" height="33" fill="#f2c14e"/></g>
        <g transform="translate(212 70)"><circle cx="18" cy="42" r="20" fill="#fff"/><circle cx="18" cy="14" r="13" fill="#fff"/><path d="M6 4 Q18 -16 32 6Z" fill="#e8473f"/><circle cx="33" cy="-2" r="4" fill="#fff"/></g>
      </svg>`,
  },
  {
    id: 'fruit-slice',
    title: 'Chém Trái Cây',
    blurb: 'Vung tay trước camera để chém trái cây đang bay, nối combo và tránh bom. Có chế độ 2 người đối kháng.',
    genre: 'Phản xạ',
    players: '1–2 người',
    controls: ['camera', 'mouse', 'touch'],
    accent: '#ff9f1c',
    scoreUnit: 'điểm',
    records: [{ id: 'fruit-slice', label: '60 giây' }, { id: 'fruit-slice-classic', label: '3 mạng' }],
    cover: `
      <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><linearGradient id="fs-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1d2b1f"/><stop offset="1" stop-color="#3b2a17"/></linearGradient></defs>
        <rect width="320" height="180" fill="url(#fs-bg)"/>
        <g transform="translate(92 92) rotate(-18)"><path d="M-40 0 A40 40 0 0 1 40 0Z" fill="#3a9b45"/><path d="M-34 0 A34 34 0 0 1 34 0Z" fill="#ff5a5f"/><g fill="#2a1a14"><ellipse cx="-14" cy="-12" rx="2" ry="3.5"/><ellipse cx="0" cy="-20" rx="2" ry="3.5"/><ellipse cx="14" cy="-12" rx="2" ry="3.5"/></g></g>
        <g transform="translate(112 122) rotate(14)"><path d="M-40 0 A40 40 0 0 0 40 0Z" fill="#3a9b45"/><path d="M-34 0 A34 34 0 0 0 34 0Z" fill="#ff5a5f"/></g>
        <g transform="translate(228 66)"><circle r="26" fill="#ff9f1c"/><circle r="20" fill="#ffc15e"/><g stroke="#ff9f1c" stroke-width="2"><path d="M0 0 L0 -20"/><path d="M0 0 L17 -10"/><path d="M0 0 L17 10"/><path d="M0 0 L0 20"/><path d="M0 0 L-17 10"/><path d="M0 0 L-17 -10"/></g></g>
        <g transform="translate(250 136)"><circle r="17" fill="#d7263d"/><path d="M0 -17 Q4 -26 10 -26" stroke="#5b3a1a" stroke-width="3" fill="none"/></g>
        <path d="M20 160 Q150 60 300 20" stroke="#fff" stroke-width="5" stroke-linecap="round" fill="none" opacity=".9"/>
        <path d="M20 160 Q150 60 300 20" stroke="#fff" stroke-width="14" stroke-linecap="round" fill="none" opacity=".18"/>
      </svg>`,
  },
  {
    id: 'pose-wall',
    title: 'Tạo Dáng Qua Tường',
    blurb: 'Bức tường có lỗ hình người đang lao tới. Giơ tay đúng dáng và giữ yên để chui qua. Có chế độ 2 người đối kháng.',
    genre: 'Vận động toàn thân',
    players: '1–2 người',
    controls: ['camera', 'keyboard', 'touch'],
    accent: '#3dd6c6',
    scoreUnit: 'điểm',
    cover: `
      <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="pw-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#101a2b"/><stop offset="1" stop-color="#22385c"/></linearGradient>
          <pattern id="pw-brick" width="40" height="20" patternUnits="userSpaceOnUse"><rect width="40" height="20" fill="#d9663b"/><path d="M0 19.5 H40 M20 0 V10 M0 10 H40 M0 10 V20 M40 10 V20" stroke="#9c4224" stroke-width="2"/></pattern>
          <mask id="pw-hole"><rect width="320" height="180" fill="#fff"/>
            <g fill="#000" stroke="#000" stroke-linecap="round" stroke-linejoin="round"><circle cx="160" cy="58" r="15"/><path d="M146 78 H174 V138 H146Z"/><path d="M148 82 L118 38 M172 82 L212 82" stroke-width="16" fill="none"/><path d="M150 136 L144 172 M170 136 L176 172" stroke-width="16" fill="none"/></g>
          </mask>
        </defs>
        <rect width="320" height="180" fill="url(#pw-bg)"/>
        <rect x="40" y="12" width="240" height="168" fill="url(#pw-brick)" mask="url(#pw-hole)"/>
        <g fill="none" stroke="#3dd6c6" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><circle cx="160" cy="58" r="15"/><path d="M148 82 L118 38 M172 82 L212 82"/></g>
      </svg>`,
  },
  {
    id: 'rhythm-drums',
    title: 'Trống Nhịp',
    blurb: 'Bốn chiếc trống quanh người bạn. Đưa tay đánh trống đúng nhịp nhạc, nối combo để nhân điểm. 3 bài từ dễ tới khó, có chế độ 2 người.',
    genre: 'Nhịp điệu',
    players: '1–2 người',
    controls: ['camera', 'keyboard', 'touch'],
    accent: '#ff4d9d',
    scoreUnit: 'điểm',
    records: [{ id: 'rhythm-drums-easy', label: 'Dễ' }, { id: 'rhythm-drums-medium', label: 'Vừa' }, { id: 'rhythm-drums-hard', label: 'Khó' }],
    cover: `
      <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><radialGradient id="rd-bg" cx="50%" cy="40%" r="75%"><stop offset="0" stop-color="#3c1e5c"/><stop offset="1" stop-color="#120a22"/></radialGradient></defs>
        <rect width="320" height="180" fill="url(#rd-bg)"/>
        <g opacity=".22"><path d="M60 0 H90 L150 180 H0Z" fill="#ff4d6d"/><path d="M230 0 H260 L320 180 H170Z" fill="#4dd2ff"/></g>
        <g stroke-width="6" fill="#f3eef9" fill-opacity=".3">
          <circle cx="92" cy="58" r="30" stroke="#ffb020"/><circle cx="92" cy="132" r="30" stroke="#ff4d6d"/>
          <circle cx="228" cy="58" r="30" stroke="#4dd2ff"/><circle cx="228" cy="132" r="30" stroke="#9b7bff"/>
        </g>
        <circle cx="228" cy="58" r="44" fill="none" stroke="#4dd2ff" stroke-width="4" opacity=".7"/>
        <circle cx="92" cy="132" r="56" fill="none" stroke="#ff4d6d" stroke-width="3" opacity=".45"/>
        <circle cx="228" cy="58" r="13" fill="#ffd84a" stroke="#fff" stroke-width="3"/>
        <g fill="#fff" opacity=".85"><path d="M152 70 v-26 l14 -4 v26" stroke="#fff" stroke-width="4" fill="none"/><circle cx="148" cy="72" r="6"/><circle cx="162" cy="68" r="6"/></g>
      </svg>`,
  },
  {
    id: 'snow-guard',
    title: 'Đỡ Bóng Tuyết',
    blurb: 'Người tuyết ném bóng tuyết vào bạn. Đưa tay chặn từng quả, dùng hai tay cho bóng to, né cầu băng và chụp hộp quà. Có chế độ 2 người.',
    genre: 'Phản xạ',
    players: '1–2 người',
    controls: ['camera', 'mouse', 'touch'],
    accent: '#6fd3ff',
    scoreUnit: 'điểm',
    cover: `
      <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <linearGradient id="sg-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#081428"/><stop offset="1" stop-color="#1f3d6e"/></linearGradient>
          <radialGradient id="sg-ball" cx="35%" cy="35%" r="70%"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#e6f1ff"/><stop offset="1" stop-color="#a9c4e8"/></radialGradient>
        </defs>
        <rect width="320" height="180" fill="url(#sg-sky)"/>
        <path d="M0 120 Q80 110 160 118 T320 114 V180 H0Z" fill="#eef4ff"/>
        <g transform="translate(160 104) scale(.55)"><circle cy="30" r="34" fill="#fff"/><circle cy="-16" r="24" fill="#fff"/><circle cy="-52" r="17" fill="#fff"/><path d="M2 -52 L22 -48 L2 -46Z" fill="#ff8a2a"/><rect x="-20" y="-38" width="40" height="8" fill="#d33b3b"/></g>
        <circle cx="70" cy="62" r="26" fill="url(#sg-ball)"/>
        <circle cx="70" cy="62" r="40" fill="none" stroke="#bfefff" stroke-width="4" opacity=".8"/>
        <g transform="translate(52 82)"><ellipse rx="15" ry="18" fill="#5ee7ff"/><rect x="-15" y="11" width="30" height="7" fill="#fff"/></g>
        <g transform="translate(250 70) rotate(20)"><path d="M0 -24 L7 -7 L24 0 L7 7 L0 24 L-7 7 L-24 0 L-7 -7Z" fill="#8fdcff" stroke="#ff5a6e" stroke-width="3"/></g>
        <circle cx="250" cy="70" r="36" fill="none" stroke="#ff5a6e" stroke-width="3" stroke-dasharray="9 7"/>
        <g fill="#fff" opacity=".8"><circle cx="30" cy="20" r="2"/><circle cx="120" cy="30" r="1.6"/><circle cx="200" cy="18" r="2"/><circle cx="300" cy="34" r="1.6"/><circle cx="160" cy="50" r="1.5"/></g>
      </svg>`,
  },
  {
    id: 'gift-catch',
    title: 'Bắt Quà Rơi',
    blurb: 'Quà Giáng sinh rơi khắp trời. Bước sang trái, sang phải để hứng vào bao tải, tránh cục than, nhặt ngôi sao để nhân đôi điểm. Có chế độ 2 người.',
    genre: 'Vận động toàn thân',
    players: '1–2 người',
    controls: ['camera', 'keyboard', 'mouse', 'touch'],
    accent: '#ff6b5e',
    scoreUnit: 'điểm',
    cover: `
      <svg viewBox="0 0 320 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs><linearGradient id="gc-sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1a0f33"/><stop offset="1" stop-color="#53306e"/></linearGradient></defs>
        <rect width="320" height="180" fill="url(#gc-sky)"/>
        <g fill="#24163d"><rect x="0" y="120" width="70" height="60"/><path d="M-6 120 L35 92 L76 120Z"/><rect x="250" y="110" width="70" height="70"/><path d="M244 110 L285 82 L326 110Z"/></g>
        <g fill="#ffd27a"><rect x="16" y="134" width="12" height="14"/><rect x="270" y="126" width="12" height="14"/></g>
        <g transform="translate(110 40) rotate(-10)"><rect x="-16" y="-12" width="32" height="28" fill="#2f9e5b"/><rect x="-18" y="-16" width="36" height="8" fill="#3cb86c"/><rect x="-3" y="-16" width="6" height="32" fill="#fff"/></g>
        <g transform="translate(210 62) rotate(12)"><rect x="-13" y="-10" width="26" height="22" fill="#d6453d"/><rect x="-15" y="-13" width="30" height="7" fill="#ee5a50"/><rect x="-2.5" y="-13" width="5" height="25" fill="#ffd84a"/></g>
        <path d="M250 26 l5 11 12 1 -9 8 3 12 -11 -6 -11 6 3 -12 -9 -8 12 -1z" fill="#ffd84a"/>
        <circle cx="70" cy="70" r="11" fill="#1b1b1f" stroke="#ff5a3d" stroke-width="2.5"/>
        <g transform="translate(160 140)"><ellipse cy="0" rx="40" ry="9" fill="#3a2412"/><path d="M-40 0 Q-56 34 -32 48 H32 Q56 34 40 0 Q0 12 -40 0Z" fill="#b5763d"/><path d="M-40 0 A40 9 0 0 0 40 0" fill="none" stroke="#ffd84a" stroke-width="5"/></g>
        <g fill="#fff" opacity=".75"><circle cx="40" cy="24" r="2"/><circle cx="150" cy="14" r="1.6"/><circle cx="290" cy="60" r="2"/><circle cx="180" cy="100" r="1.5"/></g>
      </svg>`,
  },
];

export const CONTROL_LABELS = {
  camera: 'Camera',
  keyboard: 'Bàn phím',
  touch: 'Cảm ứng',
  mouse: 'Chuột',
};
