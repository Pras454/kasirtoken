#!/usr/bin/env python3
import os, textwrap
from PIL import Image, ImageDraw, ImageFont, ImageFilter

BASE = os.path.expanduser("~/workspace/longtail-track4-consumer")
OUT = os.path.join(BASE, "video")
FRAMES = os.path.join(OUT, "frames")
os.makedirs(FRAMES, exist_ok=True)
W, H = 1280, 720
BG = (7, 18, 14); PANEL=(13,32,24); GREEN=(52,232,168); WHITE=(245,250,247); MUTED=(170,195,182); GOLD=(245,197,66)
BOLD="/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf"
REG="/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"
def font(p,s): return ImageFont.truetype(p,s)

desktop = Image.open(os.path.join(BASE,"screenshots/desktop.png")).convert("RGB")
mobile = Image.open(os.path.join(BASE,"screenshots/mobile.png")).convert("RGB")

scenes = [
 dict(kicker="KASIRTOKEN  •  CONSUMER APPS", title="Price in Rupiah.\nGet paid in any\nSolana token.",
      bullets=["Built for Indonesian small merchants","Live CoinGecko prices in IDR","Solana Pay QR + on-chain verification"],
      crop=(0,0,1440,760), narration="Indonesian merchants price in Rupiah, but their customers may hold Solana tokens. Converting through a stale dollar rate eats the margin. KasirToken is a Rupiah cashier that lets the customer pay in any Solana token, priced live in Rupiah."),
 dict(kicker="STEP 1  •  THE CART", title="A normal cart,\nin Rupiah",
      bullets=["Two coffees + one chicken rice","Subtotal: Rp55,000","Menu, custom amount, discount"],
      crop=(35,110,480,980), narration="Step one is an ordinary cashier. Two coffees and one chicken rice make a cart of fifty-five thousand Rupiah. The merchant can add menu items, a custom amount, or a discount, exactly like a normal till."),
 dict(kicker="STEP 2  •  COINGECKO IDR PRICES", title="Eight tokens,\npriced in Rupiah",
      bullets=["One CoinGecko simple/price call","vs_currencies = idr, 24h change shown","Formula visible, rounded up, never underpaid"],
      crop=(495,110,945,980), narration="Step two, the customer picks how to pay. One CoinGecko simple price call prices SOL, USDC, BONK, and five more tokens directly in Rupiah. The formula is on screen: fifty-five thousand divided by the Rupiah price, rounded up so the merchant is never underpaid."),
 dict(kicker="STEP 3  •  SOLANA PAY QR", title="Scan. Pay from\nyour own wallet.",
      bullets=["QR generated locally, no external service","Fresh reference + memo per order","120-second quote lock"],
      crop=(960,110,1405,1180), narration="Step three creates a Solana Pay QR code, generated locally with no external service. Each order gets a fresh reference and memo, and the quote locks for one hundred twenty seconds. The customer scans and pays from their own wallet. This demo recipient is labelled do not pay."),
 dict(kicker="STEP 4  •  VERIFY ON SOLANA", title="Verify before\nthe goods leave",
      bullets=["getSignatureStatuses on Solana RPC","Confirmed / finalized / failed, plainly shown","Receipt history + JSON export"],
      crop=(35,1210,700,1600), narration="Before the goods leave the counter, the merchant pastes the transaction signature. KasirToken checks it on Solana with get Signature Statuses, and shows confirmed, finalized, or failed in plain language. Every receipt is kept in history and can be exported as JSON."),
 dict(kicker="KASIRTOKEN", title="Rupiah prices.\nSolana settlement.\nNo custody.",
      bullets=["Never connects a wallet, never signs","Data by CoinGecko API","pras454.github.io/kasirtoken"],
      crop=(0,0,1440,760), narration="KasirToken never connects a wallet, never signs, and never custodies funds. Rupiah prices from CoinGecko, settlement on Solana, verification before the goods leave. That is a cashier a small merchant can actually use."),
]

for i, sc in enumerate(scenes, 1):
    img = Image.new("RGB",(W,H),BG)
    d = ImageDraw.Draw(img)
    # screenshot crop on right
    crop = desktop.crop(sc["crop"])
    # fit into 560x640
    crop.thumbnail((560,640))
    x = W - crop.width - 40; y = (H-crop.height)//2
    # border
    d.rounded_rectangle([x-6,y-6,x+crop.width+6,y+crop.height+6], radius=18, outline=(38,80,62), width=3)
    img.paste(crop,(x,y))
    d = ImageDraw.Draw(img)
    # left text
    d.rounded_rectangle([48,52,48+len(sc["kicker"])*11+28,92], radius=20, fill=(16,52,38))
    d.text((64,62), sc["kicker"], font=font(BOLD,17), fill=GREEN)
    ty=125
    for line in sc["title"].split("\n"):
        d.text((48,ty), line, font=font(BOLD,52), fill=WHITE); ty+=62
    ty+=18
    for b in sc["bullets"]:
        d.ellipse([52,ty+9,64,ty+21], fill=GREEN)
        for j,line in enumerate(textwrap.wrap(b,34)):
            d.text((78,ty), line, font=font(REG,23), fill=MUTED); ty+=30
        ty+=8
    d.text((48,H-42), "Data by CoinGecko API  •  Demo recipient: do not pay", font=font(REG,17), fill=(120,150,135))
    img.save(os.path.join(FRAMES,f"{i}.png"))
    with open(os.path.join(OUT,f"scene{i}.txt"),"w") as f: f.write(sc["narration"])
with open(os.path.join(OUT,"narration.txt"),"w") as f:
    f.write("\n\n".join(s["narration"] for s in scenes)+"\n")
print("frames done")
