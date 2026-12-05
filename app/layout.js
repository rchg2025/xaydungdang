import { Be_Vietnam_Pro } from 'next/font/google';
import './globals.css';

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ['latin', 'vietnamese'],
  weight: ['400', '500', '600', '700', '800'],
  display: 'swap',
  variable: '--font-sans',
});

export const metadata = {
  title: 'Hệ thống Tra cứu Quy trình tiếp nhận hồ sơ Kết nạp Đảng',
  description: 'Tra cứu Quy trình tiếp nhận hồ sơ Kết nạp Đảng là hệ thống hỗ trợ theo dõi tiến độ xử lý hồ sơ kết nạp Đảng viên trực tuyến, giúp tra cứu nhanh chóng, chính xác và minh bạch bằng số CCCD hoặc Chi bộ/Đảng bộ cơ sở. Website cung cấp thông tin cập nhật về tình trạng xử lý hồ sơ, góp phần nâng cao hiệu quả cải cách hành chính, chuyển đổi số trong công tác xây dựng Đảng và phục vụ tổ chức, cá nhân thuận tiện mọi lúc, mọi nơi. Truy cập: https://xdd.phuongchanhhung.vn',
  keywords: 'kết nạp đảng, quy trình, đảng viên, tra cứu, quản lý, phường chánh hưng, tp hcm',
  openGraph: {
    title: 'Hệ thống Tra cứu Quy trình tiếp nhận hồ sơ Kết nạp Đảng',
    description: 'Tra cứu Quy trình tiếp nhận hồ sơ Kết nạp Đảng là hệ thống hỗ trợ theo dõi tiến độ xử lý hồ sơ kết nạp Đảng viên trực tuyến, giúp tra cứu nhanh chóng, chính xác và minh bạch bằng số CCCD hoặc Chi bộ/Đảng bộ cơ sở.',
    url: 'https://xdd.phuongchanhhung.vn',
    siteName: 'Hệ thống Tra cứu Quy trình tiếp nhận hồ sơ Kết nạp Đảng',
    images: [
      {
        url: 'https://xdd.phuongchanhhung.vn/og-image.jpg',
        width: 1200,
        height: 630,
        alt: 'Hệ thống Tra cứu Quy trình tiếp nhận hồ sơ Kết nạp Đảng',
      },
    ],
    locale: 'vi_VN',
    type: 'website',
  },
  verification: {
    google: 'Cx6XkiddX1vPfqrc1j8f4lbTWOGqkMrwFYMFngZ2jpg',
  },
  icons: {
    icon: [
      { url: '/icon-flag.png?v=2', type: 'image/png' },
      { url: '/favicon.ico?v=2', sizes: 'any' },
    ],
    shortcut: '/favicon.ico?v=2',
    apple: '/apple-icon.png?v=2',
  },
};

export default function RootLayout({ children }) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function() {
                try {
                  var theme = localStorage.getItem('theme');
                  if (theme === 'dark') {
                    document.documentElement.classList.add('dark-theme');
                    document.documentElement.setAttribute('data-theme', 'dark');
                    document.documentElement.style.setProperty('--color-bg-primary', '#141311');
                  }
                } catch (e) {}
              })();
            `,
          }}
        />
      </head>
      <body className={beVietnamPro.className}>
        {children}
      </body>
    </html>
  );
}
