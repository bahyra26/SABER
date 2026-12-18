import { ImageResponse } from "next/og";

export async function GET() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "48px 56px",
          background:
            "linear-gradient(135deg, #6d6a3e 0%, #807d4a 38%, #b7ab6f 76%, #ebd67b 100%)",
          color: "#24231d",
          fontFamily: "sans-serif",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            width: "100%",
            height: "100%",
            borderRadius: "36px",
            backgroundColor: "#fbf7e8",
            border: "2px solid #e5e2d7",
            padding: "46px 54px",
            boxShadow: "0 28px 64px rgba(36, 35, 29, 0.24)",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              width: "100%",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "56px",
                  height: "56px",
                  borderRadius: "16px",
                  backgroundColor: "#807d4a",
                  color: "#fbf7e8",
                  fontSize: "30px",
                  fontWeight: 900,
                }}
              >
                S
              </div>
              <div style={{ display: "flex", flexDirection: "column" }}>
                <span
                  style={{
                    fontSize: "28px",
                    fontWeight: 900,
                    letterSpacing: "0.06em",
                    color: "#24231d",
                    lineHeight: 1.1,
                  }}
                >
                  SABER
                </span>
                <span
                  style={{
                    fontSize: "15px",
                    fontWeight: 600,
                    color: "#807d4a",
                    letterSpacing: "0.04em",
                  }}
                >
                  SISA BERMANFAAT
                </span>
              </div>
            </div>

            <div
              style={{
                display: "flex",
                alignItems: "center",
                borderRadius: "999px",
                backgroundColor: "#e9e8d9",
                border: "1px solid #d4d0c3",
                padding: "10px 22px",
                fontSize: "18px",
                fontWeight: 700,
                color: "#24231d",
              }}
            >
              saber.web.id
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div
              style={{
                display: "flex",
                fontSize: "68px",
                fontWeight: 900,
                lineHeight: 1.05,
                letterSpacing: "-0.02em",
                color: "#24231d",
              }}
            >
              Kembali Bernilai.
            </div>
            <div
              style={{
                display: "flex",
                fontSize: "30px",
                fontWeight: 500,
                lineHeight: 1.35,
                color: "#45433b",
                maxWidth: "920px",
              }}
            >
              Marketplace bahan sisa produksi UMKM terverifikasi untuk diolah ulang menjadi produk bernilai ekonomi.
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: "16px" }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                borderRadius: "999px",
                backgroundColor: "#807d4a",
                color: "#ffffff",
                padding: "12px 24px",
                fontSize: "18px",
                fontWeight: 700,
              }}
            >
              Kurasi Aman Berlapis
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                borderRadius: "999px",
                backgroundColor: "#ebd67b",
                color: "#24231d",
                padding: "12px 24px",
                fontSize: "18px",
                fontWeight: 700,
              }}
            >
              AI Upcycling Studio
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                borderRadius: "999px",
                backgroundColor: "#ffffff",
                border: "1.5px solid #c9c7bf",
                color: "#24231d",
                padding: "12px 24px",
                fontSize: "18px",
                fontWeight: 700,
              }}
            >
              Pengiriman Se-Indonesia
            </div>
          </div>
        </div>
      </div>
    ),
    {
      width: 1200,
      height: 630,
      headers: {
        "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400",
      },
    },
  );
}
