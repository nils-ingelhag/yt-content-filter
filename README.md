# YouTube Content Filter

A Chrome extension that uses AI to filter out brainrot, clickbait, and news from your YouTube recommendations. It also blocks YouTube Shorts entirely.

## What it does

- **AI classification**: Uses GPT-4o-mini to analyze video titles and thumbnails, hiding videos classified as brainrot, clickbait, drama, rage-bait, or news/political commentary
- **Blocks Shorts**: Hides all Shorts shelves and redirects `/shorts/` URLs back to the homepage
- **Subscription whitelist**: Videos from channels you're subscribed to are never filtered
- **Caching**: Classifications are cached for 7 days to minimize API calls
- **Stats popup**: See how many videos have been hidden/kept and browse blocked videos

## Installation

1. Download or clone this repository
2. Open Chrome and go to `chrome://extensions/`
3. Enable **Developer mode** (toggle in the top right)
4. Click **Load unpacked** and select the folder containing these files
5. Click the extension icon in the toolbar and enter your [OpenAI API key](https://platform.openai.com/api-keys)

## Requirements

- An OpenAI API key (uses GPT-4o-mini, which is very cheap — typically fractions of a cent per classification)

## How it works

1. When you browse YouTube, the extension scans video recommendations on the page
2. Videos from your subscribed channels are automatically whitelisted
3. Other videos are sent to GPT-4o-mini with their title and thumbnail for classification
4. Videos classified as brainrot or news are hidden; everything else is kept
5. Results are cached so the same video isn't classified twice

## Categories that get filtered

- Clickbait, rage-bait, drama, reaction content
- "Sigma" content, cringe compilations, prank videos
- Celebrity gossip and drama
- Political news, pundit commentary, partisan content
- Breaking news and current events segments

## Categories that are kept

- Educational content, tutorials, how-tos
- Technology reviews and deep-dives
- Documentaries, video essays, interviews
- Music, art, creative content
- Comedy (that isn't rage-bait)
- Sports, gaming, cooking, travel, fitness, hobbies
