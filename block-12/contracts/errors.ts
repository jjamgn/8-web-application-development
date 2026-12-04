export const ERROR_DEFINITIONS = {
  INVALID_REQUEST: [400, false, 'Yêu cầu không hợp lệ.'],
  INVALID_QUERY: [400, false, 'Tham số truy vấn không hợp lệ.'],
  INVALID_CURSOR: [400, false, 'Mốc lịch sử không hợp lệ.'],
  INVALID_MULTIPART: [400, false, 'Yêu cầu phải chứa đúng một tệp ảnh.'],
  ORIGIN_NOT_ALLOWED: [403, false, 'Origin không được phép.'],
  NOT_FOUND: [404, false, 'Đường dẫn không tồn tại.'],
  ROOM_NOT_FOUND: [404, false, 'Phòng không tồn tại.'],
  IMAGE_NOT_FOUND: [404, false, 'Ảnh không tồn tại hoặc chưa được gắn.'],
  MESSAGE_ID_CONFLICT: [409, false, 'Mã tin nhắn đã được dùng với nội dung khác.'],
  IMAGE_UNAVAILABLE: [409, false, 'Ảnh không thể gắn vào tin nhắn.'],
  NOT_JOINED: [409, false, 'Hãy tham gia phòng trước khi gửi tin.'],
  ROOM_MISMATCH: [409, false, 'Yêu cầu không khớp với phòng hiện tại.'],
  DISPLAY_NAME_MISMATCH: [409, false, 'Tên hiển thị không khớp với tên đã dùng để tham gia phòng.'],
  CONTENT_TOO_LARGE: [413, false, 'Nội dung vượt giới hạn 10 KiB.'],
  FILE_TOO_LARGE: [413, false, 'Tệp ảnh vượt giới hạn 5 MiB.'],
  REQUEST_TOO_LARGE: [413, false, 'Yêu cầu vượt giới hạn dung lượng.'],
  UNSUPPORTED_IMAGE_TYPE: [415, false, 'Chỉ chấp nhận ảnh JPEG hoặc PNG tĩnh.'],
  EMPTY_MESSAGE: [422, false, 'Tin nhắn cần có chữ hoặc ảnh.'],
  CONTENT_BLOCKED: [422, false, 'Tin nhắn có từ ngữ thô tục hoặc đe dọa bạo lực. Hãy sửa nội dung trước khi gửi.'],
  INVALID_IMAGE: [422, false, 'Không thể đọc tệp ảnh.'],
  IMAGE_DIMENSIONS_EXCEEDED: [422, false, 'Ảnh vượt giới hạn kích thước.'],
  UNSUPPORTED_CONTENT_VERSION: [422, false, 'Định dạng hoặc phiên bản nội dung chưa được hỗ trợ.'],
  RATE_LIMITED: [429, true, 'Bạn đã gửi quá nhiều yêu cầu. Hãy thử lại sau.'],
  INTERNAL_ERROR: [500, false, 'Máy chủ không xử lý được yêu cầu.'],
  MEDIA_INTEGRITY_ERROR: [502, false, 'Dữ liệu ảnh trong kho không toàn vẹn.'],
  DATABASE_UNAVAILABLE: [503, true, 'Cơ sở dữ liệu tạm thời không khả dụng.'],
  STORAGE_UNAVAILABLE: [503, true, 'Kho ảnh tạm thời không khả dụng.'],
  SERVER_BUSY: [503, true, 'Máy chủ đang bận. Hãy thử lại sau.'],
} as const;

export type ErrorCode = keyof typeof ERROR_DEFINITIONS;
export type ErrorDto = { code: ErrorCode; message: string; retryable: boolean };

export class DomainError extends Error {
  constructor(readonly code: ErrorCode, options?: ErrorOptions) {
    super(ERROR_DEFINITIONS[code][2], options);
    this.name = 'DomainError';
  }

  get status(): number {
    return ERROR_DEFINITIONS[this.code][0];
  }

  toDto(): ErrorDto {
    const [, retryable, message] = ERROR_DEFINITIONS[this.code];
    return { code: this.code, message, retryable };
  }
}
