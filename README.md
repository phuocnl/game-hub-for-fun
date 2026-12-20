# Game Hub

Bộ sưu tập game vận động chơi trên trình duyệt. Trang Hub liệt kê các game; mỗi game là một trang riêng, có thể điều khiển bằng cơ thể qua webcam hoặc bằng bàn phím, chuột, cảm ứng.

| Game | Thể loại | Điều khiển |
|---|---|---|
| [Santa Dash](#santa-dash-) | Chạy vô tận 3D, 1–2 người | Nhảy, ngồi, nghiêng người · bàn phím · cảm ứng |
| [Chém Trái Cây](#chém-trái-cây-) | Phản xạ, 1–2 người | Vung tay · chuột · cảm ứng |
| [Tạo Dáng Qua Tường](#tạo-dáng-qua-tường-) | Vận động toàn thân, 1–2 người | Tạo dáng hai tay · bàn phím · cảm ứng |
| [Trống Nhịp](#trống-nhịp-) | Nhịp điệu, 1–2 người | Đánh trống bằng tay · bàn phím · cảm ứng |
| [Đỡ Bóng Tuyết](#đỡ-bóng-tuyết-) | Phản xạ, 1–2 người | Chặn bóng bằng tay · chuột · cảm ứng |
| [Bắt Quà Rơi](#bắt-quà-rơi-) | Vận động toàn thân, 1–2 người | Bước sang trái / phải · bàn phím · chuột · cảm ứng |

## Chạy

```bash
npm install
npm run dev        # mở http://localhost:5173 (trang Hub)
npm test           # kiểm thử logic của mọi game
npm run build      # bản tĩnh trong dist/, deploy lên host https bất kỳ (kể cả thư mục con)
```

Camera chỉ hoạt động khi mở game qua `localhost` hoặc `https`.

## Cấu trúc Hub

| Đường dẫn | Vai trò |
|---|---|
| `index.html`, `src/hub/` | Trang Hub. Danh sách game nằm trong `src/hub/games.js` |
| `games/<id>/index.html` | Trang của từng game. Vite tự nhận mọi thư mục trong `games/` |
| `src/games/<id>/` | Code của từng game |
| `tests/<id>/` | Test logic của từng game. `tests/shared/` là test của phần dùng chung |

### Phần dùng chung (`src/shared/`)

| File | Dùng để |
|---|---|
| `camera.js` | `startPoseCamera()`: mở webcam và tải model **một lần** cho cả trang, báo tiến trình; `cameraErrorText()` giải thích lỗi bằng lời dễ hiểu (chặn quyền, không có camera, không phải https…) |
| `pose.js` | Webcam và MediaPipe Pose Landmarker ở mức thấp, vẽ khung xương. Chỉ được tải khi người chơi bật camera |
| `body.js` | Đổi điểm khung xương ra tọa độ màn hình (đã lật như gương, khớp với hình camera phủ kín màn hình), theo dõi hai tay (`HandTracker`), chọn người gần camera nhất, chia 2 người theo nửa khung hình (`assignPlayers`), phát hiện người chơi rời khung hình để tạm dừng (`PresenceWatch`). Thuần logic, có test |
| `synth.js` | Âm thanh tổng hợp bằng Web Audio: âm lượng chung, nhớ trạng thái tắt tiếng, `tone()` và `noise()` để tạo hiệu ứng và nhạc |
| `ui.js` | Nút tắt tiếng + phím `M` (`bindMute`), chữ lớn giữa màn hình (`showBanner`), định dạng số và đồng hồ |
| `base.css` | Giao diện chung: menu, nút, màn hình chờ/lỗi, HUD, bảng kết quả, phần 2 người. Mỗi game tự đặt bảng màu bằng biến CSS (`--accent`, `--bg`, `--p1`, `--p2`…) |
| `scores.js` | Kỷ lục mỗi game, lưu trong `localStorage` (`gamehub:<id>:best`) để Hub hiển thị |
| `rng.js` | Số ngẫu nhiên theo seed: cùng seed cho cùng chuỗi số, để hai người đối kháng gặp cùng một màn và test chạy lại được |
| `paths.js` | Đường dẫn tới `public/` đúng từ mọi trang. Trang game khai báo `<meta name="hub-root" content="../../">` |

**Thêm game mới:**
1. Tạo `games/<id>/index.html` (có thẻ `hub-root`) và `src/games/<id>/`. CSS của game bắt đầu bằng `@import '../../shared/base.css';` rồi đặt bảng màu riêng (xem `src/games/fruit-slice/style.css`).
2. Dùng `startPoseCamera` + `body.js` cho camera, `createSynth` cho âm thanh, `bindMute` cho nút tắt tiếng.
3. Viết luật chơi thành file thuần logic có test trong `tests/<id>/`.
4. Thêm một mục vào `src/hub/games.js`. Trong game, `Esc` ở màn hình chính quay về Hub.

---

# Santa Dash 🎅

Game chạy vô tận 3D chủ đề Giáng sinh. Người chơi **nhảy thật** trước webcam, ông già Noel trong game nhảy theo để vượt người tuyết, chồng hộp quà và xe trượt tuyết.

## Cách chơi

Đường có 3 làn. Có ba loại vật cản:

- **Vật cản dưới đất** (người tuyết, chồng quà, xe trượt), có vòng **vàng** nhấp nháy: nhảy qua. Chúng chắn 2 hoặc cả 3 làn.
- **Dây kim tuyến treo ngang đường** (xuất hiện sau 120 m), có vòng **xanh dương** và biểu ngữ "NGỒI XUỐNG!": ngồi thụp xuống và giữ cho tới khi chui qua. Nhảy lên sẽ đụng dây. Dưới dây thường có quà nằm thấp để thưởng cho người ngồi đúng lúc.
- **Tháp quà khổng lồ** (xuất hiện sau 200 m), có vòng **đỏ** và biểu ngữ "ĐỔI LÀN" kèm mũi tên chỉ về làn trống: quá cao để nhảy qua, phải sang làn khác. Tháp luôn chừa ít nhất một làn trống, và làn trống thường có quà.

| Chế độ | Nhảy | Ngồi xuống | Đổi làn |
|---|---|---|---|
| Camera | Nhảy thật | Ngồi xổm thật (hông hạ thấp) | Nghiêng người sang trái / phải và giữ; đứng thẳng lại để về làn giữa |
| Bàn phím | `Space` / `↑` / `W` | Giữ `↓` / `S` | `←` `→` / `A` `D`, mỗi lần bấm một làn |
| Cảm ứng / chuột | Chạm | Vuốt xuống và giữ ngón tay | Vuốt sang trái / phải |

### Vật phẩm đặc biệt (chỉ chế độ 1 người)

Từ 150 m trở đi, thỉnh thoảng có một vật phẩm phát sáng lơ lửng giữa hai vật cản. Hai vật phẩm cách nhau ít nhất 220 m. Chạy qua đúng làn của nó để nhặt.

- **Ngôi sao vàng:** nhân đôi mọi điểm (quãng đường và quà) trong **8 giây**. Lúc đó ông già Noel có vòng lấp lánh, góc màn hình hiện ô "★ ×2" với thanh thời gian. Thanh nhấp nháy ở 2 giây cuối. Nhặt thêm ngôi sao thì thời gian được tính lại từ đầu.
- **Trái tim đỏ:** cộng 1 mạng, tối đa 3 mạng. Trái tim chỉ xuất hiện khi bạn đang thiếu mạng. Nếu nhặt lúc đã đủ 3 mạng, trái tim được tính như một hộp quà (+50 điểm).

**Điểm** (1 người) = quãng đường (m) + 50 mỗi hộp quà + điểm thưởng từ ngôi sao.

Với camera: đứng cách camera 2–3 m, thấy toàn thân. Đứng yên 3 giây để hiệu chỉnh, rồi nhảy thử 1 lần để bắt đầu. Khi thua, nhảy một cái để chơi lại.

Phím khác: `M` bật/tắt âm thanh, `Esc` về màn hình chính của game; ở màn hình chính, `Esc` về Hub.

### 2 người đối kháng

Chọn **2 người đối kháng** ở màn hình chính (hoặc bấm phím `2`). Màn hình chia đôi: người chơi 1 là ông già Noel (bên trái), người chơi 2 là yêu tinh (bên phải). Hai người đua trên cùng một đường đua trong **90 giây**, ai nhiều điểm hơn thì thắng.

- **Điểm** = quãng đường (m) + 50 mỗi hộp quà − 100 mỗi lần va chạm.
- Va chạm không làm mất mạng nhưng nhân vật bị vấp, chạy chậm lại 1 giây.
- Không có ngôi sao hay trái tim, để hai người đua công bằng trên cùng một đường đua.
- **Camera:** một camera cho cả hai người. Hai người đứng cạnh nhau cách camera khoảng 3 m: người 1 đứng nửa trái khung hình, người 2 đứng nửa phải (theo hình trên màn hình). Mỗi người đứng yên 3 giây, rồi nhảy một cái để báo sẵn sàng. Khi cả hai đã sẵn sàng, trận đấu bắt đầu. Nếu camera không thấy một trong hai người, trận đấu tạm dừng.
- **Bàn phím:** người 1 dùng `W` nhảy, giữ `S` ngồi, `A` `D` đổi làn. Người 2 dùng `↑` nhảy, giữ `↓` ngồi, `←` `→` đổi làn. Trên màn hình cảm ứng, mỗi người chạm hoặc vuốt trên nửa màn hình của mình.

## Cách nhận diện cú nhảy

- MediaPipe Pose Landmarker (bản lite) chạy ngay trên trình duyệt. Hình ảnh không rời khỏi máy.
- Lúc hiệu chỉnh, game ghi lại độ cao hông khi đứng yên và chiều dài thân (từ vai đến hông).
- Một lần nhảy được tính khi hông nâng lên hơn 13% chiều dài thân **và** đang đi lên đủ nhanh. Vì dùng tỉ lệ nên người cao hay thấp, đứng gần hay xa đều chơi được.
- Ngồi xuống được tính khi hông hạ thấp hơn mức đứng một đoạn bằng 20% chiều dài thân, và kéo dài tới khi hông lên lại gần mức đứng. Khụy gối nhẹ (ví dụ lúc tiếp đất) không bị tính là ngồi.
- Nghiêng người được tính khi vai lệch ngang so với hông hơn 30% chiều dài thân, so với tư thế đứng lúc hiệu chỉnh. Thẳng người lại (dưới 15%) thì về làn giữa. Hướng nghiêng tính theo hình trên màn hình (đã lật như gương), nên nghiêng sang trái của bạn thì nhân vật sang trái.
- Bù độ trễ camera: nếu chạm vật cản mà người chơi nhảy (hoặc ngồi với dây kim tuyến, đổi làn với tháp quà) trong vòng 0,16 giây sau đó, vẫn được tính là qua.
- Nếu camera không thấy người chơi, game tự tạm dừng và chạy tiếp khi người chơi quay lại khung hình.

Các ngưỡng nằm trong `DEFAULTS` ở [src/games/santa-dash/jump.js](src/games/santa-dash/jump.js). Tốc độ, độ cao nhảy và khoảng cách giữa các vật cản nằm trong `CFG` ở [src/games/santa-dash/game.js](src/games/santa-dash/game.js).

## Cấu trúc (src/games/santa-dash/)

| File | Vai trò |
|---|---|
| `jump.js` | Bộ nhận diện nhảy, chia người vào từng nửa khung hình (thuần logic, có test) |
| `game.js` | Luật chơi: vật lý, sinh vật cản, va chạm, điểm, luật đối kháng (thuần logic, có test) |
| `world.js` | Cảnh 3D bằng three.js, dựng từ hình khối cơ bản |
| `src/shared/pose.js` | Webcam, MediaPipe, vẽ khung xương (dùng chung với các game khác) |
| `audio.js` | Hiệu ứng âm thanh và nhạc Jingle Bells, dựng trên `src/shared/synth.js` |
| `main.js` | Chuyển màn hình, HUD, điều khiển |

Model nhận diện nằm sẵn trong `public/models/`. File wasm của MediaPipe được tự động chép vào `public/mediapipe/` mỗi khi chạy `dev` hoặc `build`, nên game chạy được cả khi không có mạng.

---

# Chém Trái Cây 🍉

Trái cây bay lên từ dưới màn hình. Vung tay thật nhanh trước webcam để chém, chém nhiều trái trong một nhát để ăn combo, và tránh bom.

## Cách chơi

| Chế độ | Luật |
|---|---|
| **60 giây** (mặc định) | Chém được bao nhiêu thì chém. Rơi mất trái cây không bị phạt. Chém trúng bom bị trừ 50 điểm (không xuống dưới 0). |
| **3 mạng** | Mỗi trái cây rơi mất hoặc mỗi lần chém trúng bom là mất 1 mạng. Hết mạng thì thua. Càng lâu trái cây bay càng nhiều và càng nhanh. |

- **Điểm:** 10 điểm mỗi trái. Chém từ 3 trái trở lên trong cùng một nhát được thưởng thêm 10 điểm cho mỗi trái.
- **Một nhát chém** kết thúc khi tay chậm lại, đổi hướng (vung ngược lại), nhấc chuột/ngón tay lên, hoặc sau 1 giây. Vì vậy vung tay qua lại liên tục không tạo được một combo dài mãi.
- **Trái cây:** dưa hấu, thanh long, xoài, cam, táo, kiwi. **Bom** màu đen, có viền đỏ nhấp nháy và dấu ✕.
- Không có bom trong 6 giây đầu, và mỗi đợt có nhiều nhất một quả bom.

| Điều khiển | Cách chém | Bắt đầu / chơi lại |
|---|---|---|
| Camera | Vung tay nhanh. Mỗi tay có một vệt kiếm riêng (tay trái màu xanh, tay phải màu vàng) | Chém trái dưa "Bắt đầu"; sau khi thua, chém trái cam để chơi lại, trái táo để về menu |
| Chuột / cảm ứng | Giữ chuột (hoặc đặt ngón tay) rồi vuốt | Như trên, hoặc phím `Enter` |

Với camera: đứng cách camera 1–2 m để camera thấy nửa người trên và hai tay. Nếu camera không thấy bạn hơn 1 giây, game tự tạm dừng và chạy tiếp khi bạn quay lại.

Phím: `1` / `2` chọn số người chơi ở menu, `M` bật/tắt âm thanh, `Esc` về menu (ở menu thì về Hub).

### 2 người đối kháng

Chọn **2 người đối kháng** ở menu (hoặc phím `2`). Màn hình chia đôi: người chơi 1 bên trái (kiếm màu xanh), người chơi 2 bên phải (kiếm màu cam).

- Hai nửa bay ra **cùng một loạt trái cây và bom, cùng lúc, cùng đường bay**, nên trận đấu công bằng. Trái cây bay ra không phụ thuộc vào việc mỗi người chém trúng hay trượt.
- Trận đấu dài 60 giây, tính điểm như chế độ 60 giây. Ai nhiều điểm hơn thì thắng; bằng điểm là hòa. Màn kết quả có điểm, số trái chém được, combo lớn nhất và số lần trúng bom của mỗi người.
- Mỗi người chỉ chém được trái cây ở nửa của mình. Tay vung sang nửa bên kia không chém được gì.
- **Bắt đầu:** mỗi người chém trái dưa ở nửa của mình để báo sẵn sàng. Khi cả hai đã sẵn sàng, game đếm ngược 3‑2‑1.
- **Camera:** một camera cho cả hai người, đứng cạnh nhau cách camera khoảng 2 m. Người đứng nửa trái khung hình (theo hình trên màn hình) là người chơi 1. Nếu camera không thấy một trong hai người hơn 1 giây, trận đấu tạm dừng.
- **Màn hình cảm ứng:** mỗi người vuốt trên nửa màn hình của mình. Chuột chỉ có một con trỏ, nên trên máy không có màn hình cảm ứng thì 2 người cần chơi bằng camera.

## Nhận diện tay

- Dùng chung model MediaPipe Pose (bản lite) với Santa Dash, không tải thêm model. Vị trí tay là trung bình của cổ tay, khớp ngón trỏ và ngón út.
- Hình camera được lật như gương và phủ kín màn hình; vị trí tay được tính theo đúng phép biến đổi đó nên vệt kiếm nằm đúng trên tay trong hình.
- Chỉ những chuyển động nhanh hơn `minSliceSpeed` (650 đơn vị/giây, màn hình cao 1000 đơn vị) mới chém, nên để tay yên trên trái cây không tính.
- Với camera, vùng chém rộng hơn trái cây 34 đơn vị (chuột: 14) để bù cho sai số nhận diện.

Kích thước trái cây chỉnh bằng `fruitScale` (hiện là 1,5). Các thông số nằm trong `CFG` ở [src/games/fruit-slice/slice.js](src/games/fruit-slice/slice.js) và `PAD` ở [src/games/fruit-slice/main.js](src/games/fruit-slice/main.js).

## Cấu trúc (src/games/fruit-slice/)

| File | Vai trò |
|---|---|
| `slice.js` | Luật chơi: ném trái cây, vật lý, chém, combo, điểm, mạng, người thắng khi đối kháng (thuần logic, có test) |
| `render.js` | Vẽ trái cây, nửa trái bị chém, nước ép, vệt kiếm bằng canvas |
| `audio.js` | Âm thanh tổng hợp bằng Web Audio |
| `main.js` | Màn hình, HUD, chuột / cảm ứng, camera |

# Tạo Dáng Qua Tường 🧱

Một bức tường gạch có lỗ hình người lao tới từ phía sau bạn. Tạo đúng dáng hai tay như cái lỗ và giữ yên trước khi tường tới để chui qua.

## Cách chơi

- Mỗi tay có 3 tư thế: **giơ lên**, **dang ngang**, **buông xuống**. Có 8 dáng: Chữ Y, Chữ T, Giơ tay trái, Giơ tay phải, Dang tay trái, Dang tay phải, Cờ hiệu trái, Cờ hiệu phải. Hai bức tường liền nhau không bao giờ cùng dáng.
- Thẻ ở trên cùng cho biết dáng cần tạo và thanh thời gian. Tay nào đúng thì chuyển màu xanh.
- **Qua tường:** đúng dáng liên tục ít nhất 0,25 giây ngay lúc tường tới. **Hoàn hảo:** giữ đúng dáng từ 1 giây trở lên.
- **Điểm:** 100 điểm mỗi tường, +10 cho mỗi tường trong chuỗi qua liên tiếp trước đó, +50 nếu hoàn hảo.
- **1 người:** 3 mạng, mỗi lần đâm vào tường mất 1 mạng. Tường đầu tiên tới sau 4,6 giây, mỗi tường sau nhanh hơn 0,14 giây, nhanh nhất 2,2 giây.

| Điều khiển | Tạo dáng | Bắt đầu / chơi lại |
|---|---|---|
| Camera | Giơ tay thật | Giơ hai tay lên cao (chữ Y) và giữ 1 giây |
| Bàn phím | Tay trái: `W` lên, `A` ngang, `S` xuống · Tay phải: `↑` lên, `→` ngang, `↓` xuống | `Enter` |
| Chuột / cảm ứng | Các nút "Tay trái" / "Tay phải" hai bên màn hình | Chạm vào màn hình, hoặc nút "Chơi lại" |

Với camera: đứng cách camera khoảng 2 m để camera thấy đầu, vai và hai tay khi giơ lên cao. Lỗ trên tường đi theo vị trí và cỡ người của bạn trong hình. Nếu camera không thấy bạn hơn 1 giây, game tạm dừng, rồi đếm ngược 3‑2‑1 khi bạn quay lại.

Phím: `1` / `2` chọn số người chơi ở menu, `M` bật/tắt âm thanh, `Esc` về menu (ở menu thì về Hub). Mỗi bức tường mới được đọc cho trình đọc màn hình.

### 2 người đối kháng

Chọn **2 người đối kháng** (cần camera). Hai người đứng cạnh nhau trước một camera, màn hình chia đôi; người đứng nửa trái là người chơi 1. Cả hai gặp **cùng 15 bức tường giống hệt nhau, cùng lúc**. Không có mạng: đâm vào tường chỉ mất chuỗi. Ai nhiều điểm hơn thì thắng. Mỗi người giơ chữ Y 1 giây để báo sẵn sàng.

## Nhận diện dáng

- Dùng chung model MediaPipe Pose (bản lite). Mỗi tay được xếp loại theo góc từ vai tới cổ tay (nếu không thấy cổ tay thì dùng khuỷu tay): giơ lên từ 45° tới 135°, dang ngang trong khoảng ±28°, buông xuống từ −50° tới −130°. Góc nằm giữa các khoảng này là "chưa rõ" và không khớp dáng nào.
- Tay trái/phải được xác định theo vị trí trên màn hình (hình đã lật như gương), nên "tay trái" luôn là tay ở bên trái màn hình.
- Mỗi tay chỉ đổi tư thế khi tư thế mới đã thấy liên tục 0,12 giây (`PoseFilter`), nên một khung hình nhận sai không làm đứt lúc giữ dáng. Bù độ trễ của camera: đúng dáng trong 0,2 giây trước khi tường tới vẫn được tính.

Các thông số nằm trong `CFG` ở [src/games/pose-wall/wall.js](src/games/pose-wall/wall.js).

## Cấu trúc (src/games/pose-wall/)

| File | Vai trò |
|---|---|
| `wall.js` | Luật chơi: dáng, xếp loại tay từ điểm cơ thể, tường, chấm qua/đâm, điểm, mạng, bộ lọc dáng (thuần logic, có test) |
| `render.js` | Vẽ tường có lỗ hình người, người chơi, hiệu ứng vỡ tường, thẻ dáng bằng canvas |
| `audio.js` | Âm thanh tổng hợp bằng Web Audio |
| `main.js` | Màn hình, HUD, bàn phím / nút tay, camera, chế độ 2 người |

# Trống Nhịp 🥁

Bốn chiếc trống đặt quanh người chơi: hai trống trên (ngang đầu) và hai trống dưới (ngang hông), mỗi bên một cặp. Nốt nhạc hiện thành vòng tròn thu nhỏ dần về một trống. Đưa tay đánh trống đó đúng lúc vòng tròn chạm viền trống, theo nhịp bài nhạc.

## Cách chơi

| Bài | Nhịp | Số nốt | Đặc điểm |
|---|---|---|---|
| **Dễ** · Dạo Phố | 92 BPM | 78 | Chỉ nốt đúng phách, mỗi lúc một trống |
| **Vừa** · Nhịp Sân Trường | 108 BPM | 116 | Có nốt giữa phách, đôi khi hai trống cùng lúc |
| **Khó** · Lễ Hội Trống | 124 BPM | 195 | Dày nốt, nhiều lần đánh hai tay cùng lúc |

Mỗi bài dài khoảng 1 phút, không có mạng. Hai ô nhịp đầu chỉ có nhạc; ô nhịp thứ hai đếm 3‑2‑1 trước nốt đầu tiên.

- **Chấm điểm:** "Hoàn hảo" (300 điểm) nếu lệch không quá 0,07 giây, "Tốt" (100 điểm) nếu lệch không quá 0,15 giây. Với camera, hai mức này là 0,11 và 0,22 giây.
- **Combo:** cứ 10 nốt liền tay thì nhân điểm thêm 1, tối đa ×4. Nốt bị trượt, hoặc đánh vào trống khi không có nốt nào gần, đều làm mất combo, nên gõ bừa tất cả các trống không có lợi.
- **Hạng** theo độ chính xác (Hoàn hảo tính đủ, Tốt tính một nửa): S từ 95%, A từ 85%, B từ 70%, C từ 50%, còn lại D. Kỷ lục lưu riêng cho từng bài.
- Các nốt và bản nhạc được tạo từ một seed cố định của mỗi bài, nên lần nào chơi cũng giống nhau. Nốt luôn cách nhau đủ để một tay kịp di chuyển.

| Điều khiển | Đánh trống | Bắt đầu / chơi lại |
|---|---|---|
| Camera | Đưa tay vào trống. Muốn đánh lại cùng trống thì rút tay ra rồi đưa vào lại | Đưa hai tay vào hai trống trên và giữ khoảng 0,6 giây |
| Bàn phím | `E` trên trái, `D` dưới trái, `I` trên phải, `K` dưới phải (phím trên = trống trên) | `Enter` |
| Chuột / cảm ứng | Chạm vào trống | Chạm vào khoảng trống trên màn hình |

Với camera: đứng cách camera khoảng 2 m. Trống được đặt theo vị trí và cỡ vai của bạn, rồi giữ cố định trong suốt bài. Nếu camera không thấy bạn hơn 1 giây, bài nhạc tạm dừng; khi bạn quay lại, nhạc lùi về một ô nhịp rồi chạy tiếp.

Phím: `1` / `2` chọn số người chơi ở menu, `M` bật/tắt âm thanh, `Esc` về menu (ở menu thì về Hub).

### 2 người đối kháng

Hai người cùng đánh một bài, cùng các nốt, màn hình chia đôi. Ai nhiều điểm hơn thì thắng.

- **Camera:** đứng cạnh nhau cách camera khoảng 2 m, người đứng nửa trái là người chơi 1. Mỗi người đưa hai tay vào hai trống trên của mình để báo sẵn sàng.
- **Bàn phím:** người 1 dùng `Q` `A` `W` `S`, người 2 dùng `O` `L` `P` `;`. Màn hình cảm ứng thì mỗi người chạm trống ở nửa của mình.

## Đồng bộ nhạc và độ trễ

- Đồng hồ của bài nhạc là đồng hồ âm thanh của trình duyệt, nên nhạc và nốt không bị lệch nhau dù máy chậm. Nhạc được hẹn giờ trước 0,25 giây. Độ trễ của loa (`outputLatency`) được trừ đi, để nốt trên màn hình khớp với tiếng nghe thấy.
- Cú đánh bằng camera được tính sớm hơn 0,12 giây (`cameraLatency`), vì hình camera tới chậm hơn thực tế.
- Tay chỉ "đánh" khi đi vào trống. Muốn đánh lại, tay phải ra xa hơn viền trống 20%, để tay đặt sát viền không tự gõ liên tục.

Các thông số nằm trong `CFG` và `SONGS` ở [src/games/rhythm-drums/drums.js](src/games/rhythm-drums/drums.js).

## Cấu trúc (src/games/rhythm-drums/)

| File | Vai trò |
|---|---|
| `drums.js` | Bài nhạc, tạo nốt, chấm điểm, combo, hạng, vị trí trống, nhận cú đánh bằng tay (thuần logic, có test) |
| `music.js` | Phối nhạc nền của mỗi bài thành danh sách sự kiện có thời gian (thuần logic, có test) |
| `audio.js` | Đồng hồ bài nhạc, hẹn giờ phát nhạc, tiếng 4 trống, bằng Web Audio |
| `render.js` | Vẽ trống, vòng nốt, tay, chữ chấm điểm bằng canvas |
| `main.js` | Màn hình, HUD, bàn phím / chạm, camera, chế độ 2 người |

# Đỡ Bóng Tuyết ⛄

Người tuyết ở xa ném bóng vào bạn. Mỗi quả bóng bay tới một điểm quanh người bạn; đưa tay vào đúng chỗ đó để chặn trước khi bóng trúng người.

## Cách chơi

| Vật bay tới | Cách xử lý | Kết quả |
|---|---|---|
| **Bóng tuyết** (vòng xanh nhạt) | Đưa một tay vào vòng | +10 điểm. Không chặn được là bị trúng |
| **Bóng to** (viền xanh lá, chữ "2 TAY", từ giây 20) | Hai tay cùng chặn trước ngực | +30 điểm. Một tay không đủ |
| **Cầu băng gai** (vòng đỏ nét đứt có dấu ✕, từ giây 12) | **Đừng chạm**, để nó bay qua | Chạm vào là bị thương |
| **Hộp quà** (vòng vàng, từ giây 6) | Với tay chụp lấy | +50 điểm. Để bay qua thì không sao |

- Mỗi quả có một **vòng tròn đích** thu nhỏ dần ở chỗ nó sẽ tới. Tay chỉ cần ở trong vòng vào khoảng 0,22 giây cuối trước khi bóng tới (bù độ trễ camera), nên không thể đặt tay sẵn từ đầu rồi giữ yên: cầu băng sẽ bay vào đúng những chỗ đó.
- Từ giây 30 có lúc hai quả bay tới cùng lúc, luôn ở hai bên người, mỗi tay một quả.
- **Combo:** chặn bóng hoặc chụp quà liền tay; cứ 10 lần thì điểm nhân thêm 1, tối đa ×4. Bị trúng hoặc chạm cầu băng là mất combo.
- **1 người:** 3 mạng. Mất 1 mạng khi bị bóng trúng người hoặc chạm cầu băng. Bóng ném mỗi lúc một dày (1,5 giây xuống 0,6 giây một quả) và bay nhanh hơn (2 giây xuống 1,1 giây).

| Điều khiển | Chặn bóng | Bắt đầu / chơi lại |
|---|---|---|
| Camera | Đưa tay thật vào vòng đích (tay trái găng xanh, tay phải găng vàng) | Đưa hai tay chạm hai quả bóng tuyết trên vai và giữ khoảng 0,6 giây |
| Chuột / cảm ứng | Găng tay đi theo con trỏ hoặc ngón tay. Chỉ có một găng, nên một găng là đủ cho bóng to | `Enter` hoặc chạm màn hình |

Với camera: đứng cách camera 1,5–2 m để camera thấy đầu, vai và hai tay khi dang ra hay giơ lên. Các điểm bóng tới đi theo vị trí và cỡ vai của bạn trong hình, nên ai cũng với tới được. Nếu camera không thấy bạn hơn 1 giây, game tạm dừng, rồi đếm ngược 3‑2‑1 khi bạn quay lại.

Phím: `1` / `2` chọn số người chơi ở menu, `M` bật/tắt âm thanh, `Esc` về menu (ở menu thì về Hub).

### 2 người đối kháng

Màn hình chia đôi. Hai người gặp **cùng những quả bóng giống hệt nhau, cùng lúc** trong 60 giây. Không có mạng: bị trúng chỉ mất combo. Ai nhiều điểm hơn thì thắng. Màn kết quả có số lần chặn được, bị trúng, hộp quà và combo dài nhất.

- **Camera:** đứng cạnh nhau cách camera khoảng 2 m; người đứng nửa trái là người chơi 1. Mỗi người chạm hai quả bóng trên vai mình để báo sẵn sàng.
- **Màn hình cảm ứng:** mỗi người chạm trên nửa màn hình của mình.

Các thông số nằm trong `CFG` ở [src/games/snow-guard/snow.js](src/games/snow-guard/snow.js).

## Cấu trúc (src/games/snow-guard/)

| File | Vai trò |
|---|---|
| `snow.js` | Luật chơi: ném bóng, chọn điểm tới, chấm chặn / trúng / chạm băng, combo, mạng, người thắng (thuần logic, có test) |
| `render.js` | Vẽ sân tuyết, người tuyết, bóng bay theo phối cảnh, vòng đích, găng tay, hiệu ứng vỡ bằng canvas |
| `audio.js` | Âm thanh tổng hợp bằng Web Audio |
| `main.js` | Màn hình, HUD, chuột / cảm ứng, camera, chế độ 2 người |

# Bắt Quà Rơi 🎁

Ông già Noel làm rơi quà khắp trời. Bước sang trái, sang phải để hứng quà vào bao tải ở dưới màn hình.

## Cách chơi

| Vật rơi | Hứng được | Để rơi |
|---|---|---|
| **Hộp quà** | +10 điểm | Mất 1 mạng |
| **Quà to** (từ giây 10, rơi nhanh hơn) | +25 điểm | Mất 1 mạng |
| **Cục than** (viền đỏ, từ giây 5) | Mất 1 mạng | Không sao |
| **Ngôi sao** (từ giây 18, nhiều nhất 20 giây một lần) | Mọi điểm ×2 trong 6 giây | Không sao |
| **Trái tim** (chỉ khi đang thiếu mạng) | +1 mạng, tối đa 3. Đủ mạng thì tính như hộp quà | Không sao |

- **Combo:** cứ 8 món hứng liền tay thì điểm nhân thêm 1, tối đa ×4. Để rơi quà hoặc hứng phải than là mất combo.
- Quà rơi mỗi lúc một dày (1 giây xuống 0,42 giây một món) và nhanh hơn. Mỗi hộp quà luôn rơi đủ gần hộp trước để kịp di chuyển tới, kể cả khi dùng bàn phím.

| Điều khiển | Di chuyển bao tải | Bắt đầu / chơi lại |
|---|---|---|
| Camera | Bước sang trái / phải. Bao tải đi theo giữa hai vai của bạn, khuếch đại 1,8 lần (2 người: 1,5 lần) nên chỉ cần bước một hai bước | Giơ hai tay lên quá đầu và giữ khoảng 1 giây |
| Bàn phím | Giữ `←` `→` hoặc `A` `D` | `Enter` |
| Chuột / cảm ứng | Rê chuột hoặc kéo ngón tay | Chạm màn hình |

Với camera: đứng cách camera khoảng 2–3 m, chừa chỗ để bước sang hai bên. Nếu camera không thấy bạn hơn 1 giây, game tạm dừng, rồi đếm ngược 3‑2‑1 khi bạn quay lại.

Phím: `1` / `2` chọn số người chơi ở menu, `M` bật/tắt âm thanh, `Esc` về menu (ở menu thì về Hub).

### 2 người đối kháng

Màn hình chia đôi, hai bên rơi **cùng những món giống hệt nhau, cùng lúc** trong 60 giây. Không có mạng và không có trái tim: để rơi quà chỉ mất combo, hứng phải than bị trừ 30 điểm (không xuống dưới 0). Ai nhiều điểm hơn thì thắng.

- **Camera:** đứng cạnh nhau cách camera khoảng 3 m; người đứng nửa trái là người chơi 1. Mỗi người giơ hai tay lên quá đầu để báo sẵn sàng.
- **Bàn phím:** người 1 dùng `A` `D`, người 2 dùng `←` `→`. Màn hình cảm ứng thì mỗi người kéo trên nửa màn hình của mình.

Các thông số nằm trong `CFG` ở [src/games/gift-catch/catch.js](src/games/gift-catch/catch.js).

## Cấu trúc (src/games/gift-catch/)

| File | Vai trò |
|---|---|
| `catch.js` | Luật chơi: thả quà, rơi, hứng, ngôi sao, trái tim, combo, mạng, đổi vị trí người ra vị trí bao tải (thuần logic, có test) |
| `render.js` | Vẽ trời đêm, mái nhà, quà, than, ngôi sao, trái tim, bao tải bằng canvas |
| `audio.js` | Âm thanh tổng hợp bằng Web Audio |
| `main.js` | Màn hình, HUD, bàn phím / chuột / cảm ứng, camera, chế độ 2 người |
