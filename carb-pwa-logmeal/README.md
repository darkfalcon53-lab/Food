# CarbSnap PWA (Education Mode) — **LogMeal** version

A tiny, installable web app (PWA) that:
1) lets you snap/upload a meal photo,
2) calls the **LogMeal** API through a secure proxy, and
3) shows editable carbs and a transparent **education-only** insulin math screen.

> ⚠️ This is **not** a medical device. Do not make treatment decisions from this prototype.

---

## Deploy to iPhone with **Vercel** (fastest)

1. **Have your LogMeal API token ready.** (Free trial works.)

2. **Create a free Vercel account** → https://vercel.com

3. **Import this folder** (drag & drop or push to Git and “Import Project”).

4. **Environment variables** (Project → Settings → Environment Variables):
   - `LOGMEAL_API_TOKEN` = your token (just the token string, **no** `Bearer ` prefix)
   - *(optional)* `LOGMEAL_API_BASE` = `https://api.logmeal.es` (default). If you see 404s, try `https://api.logmeal.com`.
   - *(optional)* `LOGMEAL_MODEL_VERSION` = `v0.9`

5. **Deploy**. Open your Vercel URL in Safari on your iPhone.

6. **Install**: Safari → **Share** → **Add to Home Screen** → open from the icon (full screen).

7. **Test**:
   - Tap “Snap or upload your meal”, choose/take a photo.
   - Tap **Analyze with LogMeal** → review items; adjust grams.
   - Enter **ICR/ISF/Target/IOB** → **Calculate Education Dose**.

> The app caches its shell for offline use. Recognition requires internet.

---

## How the proxy talks to LogMeal

The serverless function:
1) `POST {base}/v2/image/segmentation/complete/{model}` with the image (multipart), header `Authorization: Bearer <token>`.
2) Reads the returned `imageId`.
3) `GET {base}/v2/intake/{imageId}` to fetch dishes **and** nutritional info (incl. carbs).  
4) Normalizes to `{ items:[{ label, grams, carbs_g, per100g_carb_g }], totals:{ carbs_g } }` for the front-end.

If your account returns nutrition directly in step 1, the function will parse that as a fallback.

> Endpoint shapes can vary by plan/region; that’s why `LOGMEAL_API_BASE` and `LOGMEAL_MODEL_VERSION` are environment variables you can tweak.

---

## Local dev (optional)

- `npm i -g vercel` → `vercel dev` in this folder.
- Put `LOGMEAL_API_TOKEN=...` in `.env.local` for the dev server.
- Or serve the static files with any web server and proxy `/api/meal` to a Node function using the code in `api/meal.js`.

---

## Safety & privacy

- The browser sends your photo only to your Vercel function and then to LogMeal; the function **does not store** images or results.
- This prototype is **education-only**. For real dosing recommendations you must follow a medical-device regulatory process.
