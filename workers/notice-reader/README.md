# Squeezo notice reader (Cloudflare Worker)

An optional service for the Form Notice Reader tool. The website works without it: its built-in reader runs in the browser. When this Worker is switched on, the page also asks an AI model (Cloudflare Workers AI) to read the notice, compares the AI answer with the browser reader, and flags disagreements.

What it receives: the **text of a notice**, or a **screenshot of a notice**. It never receives the visitor's own photos, signatures or documents. It does not store anything and does not log the notice.

## What you need

- A free Cloudflare account (https://dash.cloudflare.com/sign-up). Workers AI has a free daily allowance; check Cloudflare's pricing page for current limits.
- Node.js 20 or newer on your computer.

## Deploy (one time)

Run these in a terminal, from the folder `workers/notice-reader`.

1. Install the tools:

   ```
   npm install
   ```

2. Open `wrangler.toml` and change the line that starts with `ALLOWED_ORIGINS` to your real website address, for example:

   ```
   ALLOWED_ORIGINS = "https://www.yoursite.com,https://yoursite.com"
   ```

   Use the exact address people type in the browser, with `https://` and no slash at the end. Only these websites will be able to use the Worker. Keep `http://localhost:3000` only while you are testing on your own computer.

3. Log in to Cloudflare (a browser window opens; click Allow):

   ```
   npx wrangler login
   ```

4. Deploy:

   ```
   npx wrangler deploy
   ```

   At the end it prints your Worker address, like `https://squeezo-notice-reader.your-name.workers.dev`. Copy it.

5. Tell the website about it. Set this environment variable where you build the website (for example in the Vercel project settings, under Environment Variables), then build and deploy the website again:

   ```
   NEXT_PUBLIC_NOTICE_API_URL=https://squeezo-notice-reader.your-name.workers.dev
   ```

   The website's security policy (`vercel.json`) already allows requests to `https://*.workers.dev`. If you use your own domain for the Worker instead, add that domain to `connect-src` in `vercel.json`.

6. Check it works: open the Form Notice Reader page, press "Try an example" and then "Find the upload rules". The results should say "Read by AI and double-checked by the in-browser reader".

To remove the AI feature later, delete the `NEXT_PUBLIC_NOTICE_API_URL` variable and deploy the website again. Everything keeps working in the browser.

## Optional settings

| Setting | Where | What it does |
| --- | --- | --- |
| `RATE_LIMIT_PER_MINUTE` | `wrangler.toml` | How many requests one visitor (IP address) may make each minute. Default 8. |
| `TEXT_MODEL`, `VISION_MODEL` | `wrangler.toml` | Which Workers AI models to use for reading text and for reading screenshots. Defaults are `@cf/meta/llama-3.3-70b-instruct-fp8-fast` and `@cf/meta/llama-3.2-11b-vision-instruct`. See https://developers.cloudflare.com/workers-ai/models/ for the current list. |
| `TURNSTILE_SECRET` | secret | Turns on Cloudflare Turnstile checking. See the note below. |

Set a secret with `npx wrangler secret put TURNSTILE_SECRET` and paste the value when asked. Never put secrets in `wrangler.toml`.

**About Turnstile:** the Worker checks a token (`turnstileToken` in the JSON body) when `TURNSTILE_SECRET` is set. The Squeezo page does not include the Turnstile widget, because it would load a script from Cloudflare and needs extra entries in the site's security policy. Leave `TURNSTILE_SECRET` unset unless you add the widget to the page; otherwise every request will be refused.

## How it protects itself

- Only `POST` (and the browser's `OPTIONS` check) is accepted. Everything else gets 405.
- Only websites listed in `ALLOWED_ORIGINS` are served; other origins get 403 and no CORS headers.
- Size limits: about 20,000 characters of text, or a 2 MB image. Larger requests are stopped while reading.
- Input is checked: exactly one of `text` or `image`, and images must be JPG, PNG or WebP data URLs.
- A simple per-IP limit (default 8 a minute) answers with 429 and `Retry-After`. It is kept in memory per Worker instance, so it is a safety net rather than a hard guarantee. For a hard limit, add a Rate Limiting rule in the Cloudflare dashboard for this Worker's route.
- The model's answer is never trusted: every field is checked against the schema (types, ranges, allowed values, text length) and anything invalid is dropped. The website checks it again.
- The prompt tells the model to ignore instructions written inside the notice, and to leave out anything the notice does not state.

## Try it on your computer

```
npx wrangler dev
```

then post a notice to the printed address (this uses your real Cloudflare account and its AI allowance):

```
curl -X POST http://localhost:8787 -H "Origin: http://localhost:3000" -H "Content-Type: application/json" \
  -d '{"text":"Photograph: 20 KB to 50 KB, 200 x 230 pixels, JPG. Signature: 10 KB to 20 KB, 140 x 60 pixels."}'
```

## Check the code

```
npm run typecheck
```
