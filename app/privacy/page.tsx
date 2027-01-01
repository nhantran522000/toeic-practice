import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Quyền riêng tư' };
export default function Privacy() {
  return (
    <main className="mx-auto w-full max-w-2xl space-y-4 p-4 py-10">
      <h1 className="text-2xl font-semibold">Quyền riêng tư</h1>
      <p>TOEIC Practice là app luyện đề do một cá nhân làm và vận hành.</p>
      <h2 className="text-lg font-semibold">App lưu gì</h2>
      <ul className="list-disc space-y-1 pl-5">
        <li>Tên, email và ảnh đại diện từ tài khoản Google, để nhận ra bạn khi đăng nhập.</li>
        <li>Câu trả lời, điểm, bài viết và bản ghi âm bài nói của bạn.</li>
        <li>Note và thao tác của bạn lúc làm đề: mở câu nào, chọn hay đổi đáp án lúc nào, chữ bạn bôi đen, và lúc rời trang.</li>
        <li>Địa chỉ IP và loại trình duyệt của mỗi lần đăng nhập.</li>
      </ul>
      <p>App không đọc email, danh bạ hay dữ liệu nào khác trong tài khoản Google.</p>
      <h2 className="text-lg font-semibold">Dữ liệu nằm ở đâu</h2>
      <p>Trên máy chủ riêng của người vận hành và trên thiết bị của bạn. Người dùng khác không xem được bài của bạn. App không bán dữ liệu và không có quảng cáo.</p>
      <p>Để viết nhận xét hoặc chấm bài, người vận hành có thể gửi câu trả lời, note và thao tác làm đề cho các model AI, như Claude của Anthropic hoặc các model trên OpenRouter. Nhà cung cấp model có thể lưu lại nội dung này. Tên và email không được gửi kèm.</p>
      <h2 className="text-lg font-semibold">Xóa dữ liệu</h2>
      <p>Gửi yêu cầu tới email hỗ trợ hiện trên màn hình đăng nhập của Google. Bạn cũng có thể ngắt kết nối app trong phần cài đặt tài khoản Google.</p>
    </main>
  );
}
