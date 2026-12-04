const definitions = {
  INVALID_REQUEST: [400, false, 'Yêu cầu không hợp lệ.'],
  INVALID_QUERY: [400, false, 'Tham số không hợp lệ.'],
  INVALID_CURSOR: [400, false, 'Con trỏ lịch sử không hợp lệ.'],
  INVALID_MULTIPART: [400, false, 'Cần đúng một file trong trường image.'],
  ROOM_NOT_FOUND: [404, false, 'Không tìm thấy phòng.'],
  IMAGE_NOT_FOUND: [404, false, 'Không tìm thấy ảnh.'],
  MESSAGE_ID_CONFLICT: [409, false, 'Mã tin nhắn đã dùng cho nội dung khác.'],
  IMAGE_UNAVAILABLE: [409, false, 'Ảnh không còn có thể gắn vào tin nhắn.'],
  FILE_TOO_LARGE: [413, false, 'File vượt quá 5 MiB.'],
  REQUEST_TOO_LARGE: [413, false, 'Request vượt quá 6 MiB.'],
  UNSUPPORTED_IMAGE_TYPE: [415, false, 'Chỉ nhận JPEG hoặc PNG tĩnh.'],
  INVALID_IMAGE: [422, false, 'Ảnh bị hỏng hoặc không hợp lệ.'],
  IMAGE_DIMENSIONS_EXCEEDED: [422, false, 'Ảnh vượt quá 40 triệu pixel.'],
  INTERNAL_ERROR: [500, true, 'Không thể hoàn thành thao tác.'],
  MEDIA_INTEGRITY_ERROR: [502, true, 'Dữ liệu ảnh trong kho không toàn vẹn.'],
  DATABASE_UNAVAILABLE: [503, true, 'Database tạm thời không sẵn sàng.'],
  STORAGE_UNAVAILABLE: [503, true, 'Kho ảnh tạm thời không sẵn sàng.'],
  SERVER_BUSY: [503, true, 'Hệ thống đang xử lý quá nhiều ảnh.'],
} as const;
export type DomainCode = keyof typeof definitions;
export class DomainError extends Error {
  readonly status: number;
  readonly retryable: boolean;
  constructor(readonly code: DomainCode) {
    const [status, retryable, message] = definitions[code];
    super(message); this.name = 'DomainError'; this.status = status; this.retryable = retryable;
  }
  toJSON() { return { code: this.code, message: this.message, retryable: this.retryable }; }
}
export async function databaseCall<T>(operation: () => Promise<T>): Promise<T> {
  try { return await operation(); }
  catch (error) { if (error instanceof DomainError) throw error; throw new DomainError('DATABASE_UNAVAILABLE'); }
}
