# Santa Dash 🎅

Game chạy vô tận 3D chủ đề Giáng sinh, chơi trên trình duyệt. Người chơi **nhảy thật** trước webcam, ông già Noel trong game nhảy theo để vượt người tuyết, chồng hộp quà và xe trượt tuyết.

## Chạy game

```bash
npm install
npm run dev        # mở http://localhost:5173
npm test           # kiểm thử logic (bộ nhận diện nhảy và luật chơi)
npm run build      # bản tĩnh trong dist/, deploy lên host https bất kỳ
```

Camera chỉ hoạt động khi mở game qua `localhost` hoặc `https`.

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

Phím khác: `M` bật/tắt âm thanh, `Esc` về màn hình chính.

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

Các ngưỡng nằm trong `DEFAULTS` ở [src/jump.js](src/jump.js). Tốc độ, độ cao nhảy và khoảng cách giữa các vật cản nằm trong `CFG` ở [src/game.js](src/game.js).

## Cấu trúc

| File | Vai trò |
|---|---|
| `src/jump.js` | Bộ nhận diện nhảy, chia người vào từng nửa khung hình (thuần logic, có test) |
| `src/game.js` | Luật chơi: vật lý, sinh vật cản, va chạm, điểm, luật đối kháng (thuần logic, có test) |
| `src/world.js` | Cảnh 3D bằng three.js, dựng từ hình khối cơ bản |
| `src/pose.js` | Webcam, MediaPipe, vẽ khung xương |
| `src/audio.js` | Hiệu ứng âm thanh và nhạc Jingle Bells tổng hợp bằng Web Audio |
| `src/main.js` | Chuyển màn hình, HUD, điều khiển |

Model nhận diện nằm sẵn trong `public/models/`. File wasm của MediaPipe được tự động chép vào `public/mediapipe/` mỗi khi chạy `dev` hoặc `build`, nên game chạy được cả khi không có mạng.
