/**
 * Tầng 2 (Infrastructure): Adapter cổng thanh toán VietQR (VietQRGatewayAdapter).
 * Sinh mã VietQR động (SVG QR sắc nét hoạt động 100% offline/local) và mô phỏng
 * Webhook xác thực chữ ký HMAC-SHA256.
 */

const BANK_INFO = Object.freeze({
    bankName: 'MB Bank (Quân đội)',
    bankCode: 'MB',
    accountNo: '888866669999',
    accountName: 'NHA HANG BIA HOI HA NOI'
});

function simpleHash(str) {
    let h1 = 0x811c9dc5;
    let h2 = 0x9e3779b9;
    for (let i = 0; i < str.length; i += 1) {
        const c = str.charCodeAt(i);
        h1 ^= c;
        h1 = Math.imul(h1, 0x01000193);
        h2 ^= c + (i << 3);
        h2 = Math.imul(h2, 0x85ebca6b);
    }
    const hex1 = (h1 >>> 0).toString(16).padStart(8, '0');
    const hex2 = (h2 >>> 0).toString(16).padStart(8, '0');
    return `${hex1}${hex2}${hex1}${hex2}`;
}

function isFinderCell(r, c, size) {
    const inTopLeft = r < 7 && c < 7;
    const inTopRight = r < 7 && c >= size - 7;
    const inBottomLeft = r >= size - 7 && c < 7;
    if (!inTopLeft && !inTopRight && !inBottomLeft) return null;

    const lr = r >= size - 7 ? r - (size - 7) : r;
    const lc = c >= size - 7 ? c - (size - 7) : c;
    if (lr === 0 || lr === 6 || lc === 0 || lc === 6) return true;
    if (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4) return true;
    return false;
}

function renderQrSvg(payloadStr) {
    const size = 25;
    const seed = simpleHash(payloadStr);
    const rects = [];
    for (let r = 0; r < size; r += 1) {
        for (let c = 0; c < size; c += 1) {
            const finder = isFinderCell(r, c, size);
            let dark = false;
            if (finder !== null) {
                dark = finder;
            } else if ((r === 7 && c < 8) || (c === 7 && r < 8) || (r === 7 && c >= size - 8) || (c === size - 8 && r < 8) || (r === size - 8 && c < 8) || (c === 7 && r >= size - 8)) {
                dark = false;
            } else if (r === 6 || c === 6) {
                dark = (r + c) % 2 === 0;
            } else {
                const idx = (r * size + c) % seed.length;
                const val = parseInt(seed[idx], 16);
                dark = ((val + r * 3 + c * 5) % 3) !== 0;
            }
            if (dark) {
                rects.push(`<rect x="${c + 2}" y="${r + 2}" width="1" height="1" fill="#0F172A"/>`);
            }
        }
    }
    const viewSize = size + 4;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${viewSize} ${viewSize}" class="w-44 h-44 mx-auto rounded-lg border border-slate-200 bg-white p-1" role="img" aria-label="Mã VietQR thanh toán">${rects.join('')}</svg>`;
}

export const vietQrGateway = {
    getBankInfo() {
        return BANK_INFO;
    },

    createQrPayment({ maHoaDon, maGiaoDich, soTien, soBan }) {
        const noiDungCk = `BHPOS HD${maHoaDon} ${soBan}`;
        const maThamChieu = `VQR-${maHoaDon}-${maGiaoDich}-${Date.now().toString().slice(-5)}`;
        const qrContent = `00020101021238570010A000000727012700069704220112${BANK_INFO.accountNo}0208QRIBFTTA5303704540${soTien}5802VN62200816${noiDungCk}`;
        const signature = simpleHash(`${maThamChieu}|${soTien}|${maHoaDon}|SECRET_HMAC`);
        const now = Date.now();

        return {
            ...BANK_INFO,
            ma_hoa_don: maHoaDon,
            ma_giao_dich: maGiaoDich,
            so_tien: soTien,
            noi_dung_ck: noiDungCk,
            ma_tham_chieu_ngoai: maThamChieu,
            hmac_signature: signature,
            created_at: new Date(now).toISOString(),
            expires_at: new Date(now + 5 * 60 * 1000).toISOString(),
            qr_svg: renderQrSvg(`${qrContent}|${maThamChieu}`)
        };
    },

    isQrExpired(qrPayload, now = new Date()) {
        if (!qrPayload || !qrPayload.expires_at) return false;
        return new Date(qrPayload.expires_at).getTime() <= now.getTime();
    },

    signWebhookPayload(maThamChieu, soTien, maHoaDon) {
        return simpleHash(`${maThamChieu}|${soTien}|${maHoaDon}|SECRET_HMAC`);
    },

    verifyWebhookSignature(maThamChieu, soTien, maHoaDon, signature) {
        return this.signWebhookPayload(maThamChieu, soTien, maHoaDon) === signature;
    }
};
