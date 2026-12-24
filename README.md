# SaaS & AI Pricing Registry

Current pricing and price-change history for **5,100+ SaaS tools, AI-model APIs and MCP servers**, read from each vendor's own pricing page. Use it from Claude, Cursor or any MCP client as an **MCP server**, or as a plain **REST API**.

- **Browse the changelog:** [brightbuild-dev.github.io/saas-pricing-registry](https://brightbuild-dev.github.io/saas-pricing-registry/) (daily-checked products, every recorded price change)
- **Use the API / MCP server:** [apify.com/ats.ch/saas-pricing-api](https://apify.com/ats.ch/saas-pricing-api)
- **Official MCP Registry:** `io.github.brightbuild-dev/saas-pricing-api`

It answers questions such as "How much does the OpenAI API cost per million tokens right now?", "Compare Vercel, Netlify and Render pricing" or "Which AI-model APIs changed their prices since November 1?". Every answer includes the source URL and when the page was read.

## Connect it as an MCP server

The server speaks MCP over Streamable HTTP. Authenticate with your [Apify API token](https://console.apify.com/settings/integrations).

**Claude Code:**

```bash
claude mcp add --transport http saas-pricing https://ats-ch-1--saas-pricing-api.apify.actor/mcp \
  --header "Authorization: Bearer YOUR_APIFY_TOKEN"
```

**Cursor, Claude Desktop, VS Code and other clients** (`mcp.json`):

```json
{
    "mcpServers": {
        "saas-pricing": {
            "url": "https://ats-ch-1--saas-pricing-api.apify.actor/mcp",
            "headers": { "Authorization": "Bearer YOUR_APIFY_TOKEN" }
        }
    }
}
```

| Tool              | What it does                                                         | Price                                           |
| ----------------- | -------------------------------------------------------------------- | ----------------------------------------------- |
| `search_products` | Find products by name, domain or category                            | Free                                            |
| `list_categories` | All categories with product counts                                   | Free                                            |
| `get_pricing`     | Current pricing for one product                                      | $0.01 per product with prices                   |
| `compare_pricing` | Current pricing for 2 to 10 products side by side                    | $0.01 per product with prices                   |
| `pricing_changes` | Price changes since a date, by product or category, newest first     | $0.02 per query that returns at least one change |

You are not charged for unknown products, pages without public prices or empty results.

## Worked example

Asked "Did Fireworks change its DeepSeek V4.1 Flash prices in December?", an agent makes two calls:

1. `search_products` with `{"query": "fireworks"}` returns the id `fireworks-ai` (free).
2. `pricing_changes` with `{"productIds": ["fireworks-ai"], "since": "2026-12-01"}` returns a change first seen on 2026-12-05. The row `$0.0042 | $0.21 | $0.84 | DeepSeek V4.1 Flash 1017` was replaced by `$0.003 | $0.15 | $0.6 | DeepSeek V4.1 Flash 1017` ($0.02).

The agent answers: yes, cached input, input and output per 1M tokens dropped about 29%, with the link to fireworks.ai/pricing. The full responses are in the [Store README](https://apify.com/ats.ch/saas-pricing-api).

## REST API

```bash
curl -H "Authorization: Bearer YOUR_APIFY_TOKEN" \
  "https://ats-ch-1--saas-pricing-api.apify.actor/products/anthropic-api/pricing"
```

| Request                                               | Same as           |
| ----------------------------------------------------- | ----------------- |
| `GET /products/search?query=openai`                   | `search_products` |
| `GET /categories`                                     | `list_categories` |
| `GET /products/openai-api/pricing`                    | `get_pricing`     |
| `GET /compare?productIds=vercel,netlify,render`       | `compare_pricing` |
| `GET /changes?since=2026-11-01&category=ai-model-api` | `pricing_changes` |

## Coverage

About 175 AI-model and inference APIs (OpenAI, Anthropic, Google Gemini, Mistral, Groq, Together, Deepgram and others), 3,300+ MCP servers, 1,000+ B2B SaaS tools and 200+ public data APIs. Hand-checked products are read daily; the rest every 3 to 7 days. For hand-checked products, history before the first daily read was rebuilt from Wayback Machine captures.

Prices are snippets from the vendor's own page, always with the source link and the time they were read. Check the source page before you buy.

## Missing a product or found a wrong price?

[Open an issue](https://github.com/brightbuild-dev/saas-pricing-registry/issues). Searches that find nothing are counted too, and the most requested products are added first.

## This repository

Documentation and the generator for the public changelog pages (`scripts/build-site.mjs`, run daily by `.github/workflows/pages.yml`). The crawler and API code are not here.
