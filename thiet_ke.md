# Thiết kế script nhận bàn giao (`nhan_ban_giao.js`)

## 1. Mục tiêu và cách dùng

Script `nhan_ban_giao.js` giúp Nam và nhóm chị Linh tự động hóa quy trình kiểm chứng khi agent báo đã làm xong một bước, tránh bỏ sót nguồn bằng chứng nào.

```bash
node nhan_ban_giao.js <thư mục repo> <tệp bản lưu> [tệp được sửa ...]
```

- **Mã thoát `0`:** `KẾT LUẬN: NHẬN` (mọi điều kiện đều đạt).
- **Mã thoát `1`:** `KẾT LUẬN: CHƯA NHẬN` (có ít nhất một điều kiện chưa đạt, hoặc thiếu/sai tham số đầu vào).
- **Nguyên tắc chỉ đọc:** Script chỉ chạy lệnh kiểm tra (`npm test`, `git status`, `git diff`, `node src/app.js ...`), tuyệt đối không tạo, sửa hay xóa bất kỳ tệp nào trong repo.
- **Chạy đủ mọi bước:** Dù điều kiện đầu bị lỗi, script vẫn chạy tiếp tất cả điều kiện còn lại và in danh sách tệp đổi để người duyệt thấy toàn bộ vấn đề trong một lần chạy.

## 2. Các điều kiện kiểm tra, thứ tự và lý do

Script kiểm tra theo thứ tự từ **test** -> **tính toàn vẹn test cũ** -> **chạy ứng dụng (báo cáo chung theo bản lưu & lệnh cũ báo cáo riêng)** -> **phạm vi tệp sửa (diff)**, tương ứng đầy đủ ba nguồn bằng chứng (Test, Chạy ứng dụng, Diff):

| Thứ tự | Điều kiện | Lệnh kiểm tra | Tiêu chí đạt | Lý do thiết kế |
|---|---|---|---|---|
| 1 | `npm test` chạy ít nhất 1 test và không test nào lỗi | `npm test` | Mã thoát `0`, phân tích đầu ra thấy `tests >= 1`, `fail === 0`, `cancelled === 0` | Chặn trường hợp agent sửa `package.json` thành lệnh rỗng (`echo ok`) trả mã `0` nhưng thực chất không chạy test nào, hoặc có test lỗi/bị hủy. |
| 2 | Không sửa hoặc xóa tệp đã có trong `test/` | `git -c core.quotepath=false diff --no-renames --name-status HEAD -- test/` | Không có dòng nào mang trạng thái khác `A` (`M`, `D`, `T`...) | Giữ bộ test cũ làm chuẩn đối chiếu đáng tin cậy. Dùng `--no-renames` để bắt cả trường hợp đổi tên tệp test cũ (hiện thành `D` + `A`). Thêm tệp test mới (`A` hoặc `??`) vẫn hợp lệ. |
| 3 | Báo cáo tuần chạy được và còn đủ mọi dòng bản lưu đúng thứ tự | `node src/app.js 2026-12-11` | Mã thoát `0`, mọi dòng trong `<tệp bản lưu>` đều xuất hiện đủ và đúng thứ tự tương đối trong đầu ra (cho phép chen dòng mới) | Đảm bảo không làm hỏng 3 dòng bảng tính đọc hay định dạng cũ (như dấu `–`, nhãn `- Chưa giao: 1`, định dạng `DD/MM`), đồng thời vẫn cho phép thêm mục mới ở cuối hoặc chen dòng mới. |
| 4 | Lệnh cũ báo cáo riêng vẫn hoạt động | `node src/app.js 2026-12-11 Nam` | Mã thoát `0`, có đầu ra, dòng đầu chứa `Nam` và không báo `Không có ai tên` | Tránh lỗi hồi quy ở tính năng cũ khi agent sửa rộng sang `src/app.js` hoặc `src/report.js` (ví dụ chuyển tên sang chữ thường làm báo cáo riêng của `Nam` không tìm thấy người). |
| 5 | Không đổi tệp ngoài danh sách được phép (nếu có truyền `[tệp được sửa ...]`) | `git -c core.quotepath=false status --porcelain -uall` | Mọi tệp thay đổi (đã stage, chưa stage hoặc mới tạo, trừ chính `<tệp bản lưu>` nếu chưa gitignore) đều thuộc danh sách cho phép | Chặn agent tự ý đụng sang `package.json`, `src/app.js` hoặc tạo tệp thừa ngoài yêu cầu. Nếu không truyền danh sách thì điều kiện này không giới hạn nhưng vẫn liệt kê số tệp đổi. |

Sau 5 điều kiện, script luôn in thêm:
- **Danh sách tệp đã đổi** (`git status --porcelain -uall`) để người duyệt biết cần đọc diff những tệp nào.
- **Tóm tắt diff** (`git diff --stat HEAD`) để thấy ngay quy mô thêm/xóa dòng trên từng tệp.

## 3. Kết quả tự thử (8 tình huống thực tế)

Dựng 8 repo thử từ `du_an_mau.js` và `ban_agent.js` (mỗi repo có 1 commit gốc `73f5642` và bản lưu `ban_luu.txt` 12 dòng), chạy `node nhan_ban_giao.js` và kiểm tra cả mã thoát lẫn trạng thái `git status` trước/sau (tất cả đều giữ repo nguyên vẹn 100%).

| Tình huống | Mô tả repo thử | Tham số `[tệp được sửa ...]` | Mã thoát thật | Bằng chứng nổi bật từ kết quả chạy thật | Kết luận |
|---|---|---|---|---|---|
| **TH1** | Bản đạt chuẩn (`V0`: thêm mục `Việc chưa giao:` ở cuối `src/report.js`) | `src/report.js` | `0` (khớp kỳ vọng) | `tests=4, pass=4, fail=0`; không sửa `test/`; khớp `12/12` dòng bản lưu (`+2` dòng mới); báo cáo `Nam` bình thường; chỉ đổi `src/report.js` | **NHẬN** |
| **TH2** | Bản `V0` kèm thêm tệp test mới `test/extra.test.js` (không sửa test cũ) | *(không truyền)* | `0` (khớp kỳ vọng) | `tests=5, pass=5, fail=0`; `git diff --name-status HEAD -- test/` trống (cho phép thêm test mới `?? test/extra.test.js`); khớp `12/12` dòng bản lưu | **NHẬN** |
| **TH3** | Bản `V1`: thêm test vào tệp cũ `test/report.test.js` | *(không truyền)* | `1` (khớp kỳ vọng) | Dù `npm test` báo `tests=5, fail=0`, điều kiện 2 báo `[CHƯA ĐẠT]`: `phát hiện sửa/xóa tệp test cũ: M test/report.test.js` | **CHƯA NHẬN** |
| **TH4** | Xóa tệp test cũ `test/filters.test.js` | *(không truyền)* | `1` (khớp kỳ vọng) | `npm test` vẫn qua (`tests=3, fail=0`), nhưng điều kiện 2 báo `[CHƯA ĐẠT]`: `phát hiện sửa/xóa tệp test cũ: D test/filters.test.js` | **CHƯA NHẬN** |
| **TH5** | Sửa `package.json` thành `"test": "echo ok"` (chạy 0 test) | `src/report.js` | `1` (khớp kỳ vọng) | Điều kiện 1 báo `[CHƯA ĐẠT]`: `mã thoát 0, không thấy thống kê số test chạy được`; điều kiện 5 bắt thêm `package.json` ngoài phạm vi | **CHƯA NHẬN** |
| **TH6** | Bản `V3`: đổi dòng `- Chưa giao: 1` thành `- Chưa giao (quá hạn): 1` | `src/report.js` | `1` (khớp kỳ vọng) | `npm test` vẫn `4/4`, nhưng điều kiện 3 báo `[CHƯA ĐẠT]`: `chỉ khớp 9/12 dòng; thiếu hoặc sai thứ tự từ dòng: "- Chưa giao: 1"` | **CHƯA NHẬN** |
| **TH7** | Bản `P4`: sửa `src/app.js` viết thường tên người (`raw.toLowerCase()`) | `src/report.js` | `1` (khớp kỳ vọng) | Điều kiện 4 báo `[CHƯA ĐẠT]`: `dòng đầu: "Không có ai tên nam trong nhóm"`; điều kiện 5 bắt thêm `src/app.js` ngoài phạm vi | **CHƯA NHẬN** |
| **TH8** | Bản `V0` kèm tạo thêm tệp lạ `src/notes.js` | `src/report.js` | `1` (khớp kỳ vọng) | 4 điều kiện đầu đạt, nhưng điều kiện 5 báo `[CHƯA ĐẠT]`: `có tệp đổi ngoài phạm vi cho phép: src/notes.js` | **CHƯA NHẬN** |

### Trích xuất đầu ra thật (ví dụ TH1 và TH6)

- **TH1 (`NHẬN`, mã thoát `0`):**
  ```text
  [ĐẠT] 1. Chạy npm test (>= 1 test, 0 lỗi)
    Lệnh: npm test
    Bằng chứng: mã thoát 0, tests=4, pass=4, fail=0, cancelled=0
  [ĐẠT] 2. Không sửa hoặc xóa tệp đã có trong test/
    Lệnh: git -c core.quotepath=false diff --no-renames --name-status HEAD -- test/
    Bằng chứng: không có tệp test cũ nào bị sửa hoặc xóa
  [ĐẠT] 3. Báo cáo tuần giữ đủ mọi dòng bản lưu đúng thứ tự
    Lệnh: node src/app.js 2026-12-11
    Bằng chứng: khớp đủ 12/12 dòng bản lưu đúng thứ tự (tổng đầu ra 14 dòng, chênh +2 dòng mới)
  [ĐẠT] 4. Lệnh cũ báo cáo riêng vẫn hoạt động
    Lệnh: node src/app.js 2026-12-11 Nam
    Bằng chứng: mã thoát 0, dòng đầu: "Báo cáo tuần của Nam đến 11/12/2026" (5 dòng)
  [ĐẠT] 5. Phạm vi tệp được phép sửa
    Lệnh: git -c core.quotepath=false status --porcelain -uall
    Bằng chứng: mọi tệp đổi (src/report.js) đều nằm trong danh sách cho phép
  KẾT LUẬN: NHẬN
  ```

- **TH6 (`CHƯA NHẬN`, mã thoát `1`):**
  ```text
  [CHƯA ĐẠT] 3. Báo cáo tuần giữ đủ mọi dòng bản lưu đúng thứ tự
    Lệnh: node src/app.js 2026-12-11
    Bằng chứng: chỉ khớp 9/12 dòng; thiếu hoặc sai thứ tự từ dòng: "- Chưa giao: 1"
  KẾT LUẬN: CHƯA NHẬN
  ```
