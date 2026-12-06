/**
 * Màn hình 0: Đăng nhập & 1-click chọn 6 tài khoản Demo theo vai trò.
 */
import { VAI_TRO_META } from '../../domain/enums.js';
import { icons } from '../components/icons.js';
import { escapeHtml, renderBadge } from '../components/uiPrimitives.js';

export function renderLoginView({ demoAccounts, errorMsg = '' }) {
    return `
    <div class="min-h-screen bg-canvas flex flex-col justify-center py-8 px-4 sm:px-6 lg:px-8">
        <div class="mx-auto w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <!-- Brand & Login Form -->
            <section class="lg:col-span-5 rounded-2xl border border-line bg-white p-6 sm:p-8 shadow-sm flex flex-col justify-between">
                <div>
                    <div class="flex items-center gap-3">
                        <div class="flex h-12 w-12 items-center justify-center rounded-xl bg-navy text-amber-400 shadow-sm">
                            ${icons.beer('w-7 h-7')}
                        </div>
                        <div>
                            <h1 class="text-xl font-extrabold tracking-tight text-navy" translate="no">Bia Hơi POS</h1>
                            <p class="text-xs font-medium text-slate-500">Quản lý phục vụ bàn nhà hàng bia hơi</p>
                        </div>
                    </div>

                    <h2 class="mt-7 text-lg font-bold text-slate-900">Đăng nhập hệ thống</h2>
                    <p class="mt-1 text-sm text-slate-500">Nhập số điện thoại và mật khẩu nội bộ (mặc định: <code class="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-semibold text-navy">123456</code>).</p>

                    ${
                        errorMsg
                            ? `<div role="alert" class="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs font-medium text-rose-700">
                                ${escapeHtml(errorMsg)}
                            </div>`
                            : ''
                    }

                    <form id="login-form" data-form="login" class="mt-5 space-y-4">
                        <div>
                            <label for="login-phone" class="block text-xs font-semibold text-slate-700 mb-1.5">Số điện thoại</label>
                            <input
                                id="login-phone"
                                name="so_dien_thoai"
                                type="tel"
                                autocomplete="username"
                                required
                                placeholder="0901000001…"
                                value="0901000002"
                                class="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 tabular-nums"
                            />
                        </div>

                        <div>
                            <label for="login-password" class="block text-xs font-semibold text-slate-700 mb-1.5">Mật khẩu</label>
                            <input
                                id="login-password"
                                name="mat_khau"
                                type="password"
                                autocomplete="current-password"
                                required
                                placeholder="Nhập mật khẩu…"
                                value="123456"
                                class="h-11 w-full rounded-xl border border-slate-300 bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400"
                            />
                        </div>

                        <button
                            type="submit"
                            class="touch-target w-full rounded-xl bg-amberbrand px-4 py-3 text-sm font-bold text-white shadow-sm hover:bg-amberbrand-hover btn-transition cursor-pointer"
                        >
                            Đăng nhập vào ca làm việc
                        </button>
                    </form>
                </div>

                <div class="mt-6 pt-4 border-t border-line flex items-center justify-between text-xs text-slate-500">
                    <span>Đồ án PTTKHT MI3120 · HUST</span>
                    <span class="font-semibold text-navy">Clean Architecture · 32 BR</span>
                </div>
            </section>

            <!-- 1-Click Demo Role Cards -->
            <section class="lg:col-span-7 rounded-2xl border border-navy/15 bg-navy p-6 sm:p-8 text-white shadow-sm flex flex-col justify-between">
                <div>
                    <div class="flex items-center justify-between gap-2">
                        <h2 class="text-lg font-bold text-white">Truy cập nhanh 6 vai trò Demo</h2>
                        <span class="rounded-full bg-amberbrand px-3 py-1 text-xs font-bold text-white">1-Click Demo</span>
                    </div>
                    <p class="mt-1.5 text-sm text-blue-100">
                        Chọn bất kỳ nhân sự nào bên dưới để vào thẳng giao diện tác nghiệp chuyên biệt theo phân quyền RBAC.
                    </p>

                    <div class="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
                        ${demoAccounts
                            .map((acc) => {
                                const meta = VAI_TRO_META[acc.vai_tro];
                                return `
                                <button
                                    type="button"
                                    data-action="quick-login"
                                    data-phone="${escapeHtml(acc.so_dien_thoai)}"
                                    class="touch-target group text-left rounded-xl border border-white/15 bg-white/10 p-3.5 hover:bg-white hover:text-slate-900 btn-transition cursor-pointer"
                                >
                                    <div class="flex items-center justify-between gap-2">
                                        <span class="font-bold text-sm truncate">${escapeHtml(acc.ho_ten)}</span>
                                        ${renderBadge(meta, meta.short)}
                                    </div>
                                    <div class="mt-2 flex items-center justify-between text-xs opacity-85 group-hover:text-slate-600">
                                        <span class="tabular-nums font-medium">${escapeHtml(acc.so_dien_thoai)}</span>
                                        <span class="truncate max-w-[140px]">${escapeHtml(acc.khu_vuc_phu_trach || '')}</span>
                                    </div>
                                </button>`;
                            })
                            .join('')}
                    </div>
                </div>

                <div class="mt-6 rounded-xl border border-white/15 bg-navy-dark/70 p-4 text-xs text-blue-100 space-y-1">
                    <p class="font-semibold text-amber-300">Dữ liệu đã khởi tạo sẵn để kiểm thử ngay:</p>
                    <p>• Bàn <strong class="text-white">B02</strong>: đã phục vụ xong 5 món (435.000đ) — sẵn sàng thử mã <code class="text-amber-300">BIAHOI10</code> &amp; VietQR.</p>
                    <p>• Bàn <strong class="text-white">NT01</strong>: đang có món Chờ làm, Đang làm &amp; Đã xong — hiển thị trực tiếp trên KDS &amp; Phục vụ.</p>
                    <p>• Bàn <strong class="text-white">B05</strong>: trạng thái Chờ dọn; <strong class="text-white">Mực khô loại 1</strong> đang cảnh báo tồn thấp.</p>
                </div>
            </section>
        </div>
    </div>
    `;
}
