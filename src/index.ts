import {Elysia, redirect, t} from 'elysia';
import { cors } from '@elysiajs/cors'
import { XMLParser } from 'fast-xml-parser';

const app = new Elysia()

app.use(cors());

interface RSSItem {
    title: string;
    link: string;
    guid?: string | { '#text': string; '@_isPermaLink': string };
    description: string;
    pubDate: string;
}

interface RSSChannel {
    title: string;
    description: string;
    link: string;
    item: RSSItem | RSSItem[];
}

interface RSSFeed {
    rss: {
        channel: RSSChannel;
    };
}

app.onError(({ code, error }) => {
    if (code === 'VALIDATION')
        return redirect("https://docs.mikn.dev/solutions/developers/rssfetch/")
})

app.get('/', async ({ query, set }) => {
    try {
        const response = await fetch(query.url);

        if (!response.ok) {
            set.status = 400;
            return { error: `Failed to fetch RSS feed: ${response.status} ${response.statusText}` };
        }

        const xmlText = await response.text();

        const parser = new XMLParser({
            ignoreAttributes: false,
            attributeNamePrefix: '@_'
        });

        const result = parser.parse(xmlText) as RSSFeed;

        if (!result.rss || !result.rss.channel) {
            set.status = 400;
            return { error: 'Invalid RSS feed format: missing channel element' };
        }

        const channel = result.rss.channel;

        const feedInfo = {
            title: channel.title,
            description: channel.description,
            link: channel.link
        };

        let items = Array.isArray(channel.item) ? channel.item : (channel.item ? [channel.item] : []);

        if (!items || items.length === 0) {
            set.status = 400;
            return { error: 'RSS feed contains no items' };
        }

        const parseDate = (dateStr: string) => new Date(dateStr).getTime();

        items.sort((a, b) => parseDate(b.pubDate) - parseDate(a.pubDate));

        const formatItem = (item: RSSItem) => ({
            title: item.title,
            link: item.link,
            description: item.description,
            pubDate: item.pubDate
        });

        const step = query.step || 0;
        const count = query.count || 1;

        let startIndex = step;
        let endIndex = step + count;

        if (query.type === 'oldest') {
            items.reverse();
        }

        const selectedItems = items.slice(startIndex, endIndex);

        if (selectedItems.length === 0) {
            set.status = 400;
            return { error: 'Step value exceeds available articles' };
        }

        return {
            ...feedInfo,
            articles: selectedItems.map(formatItem)
        };

    } catch (error) {
        set.status = 500;
        if (error instanceof Error) {
            return { error: `Error processing RSS feed: ${error.message}` };
        }
        return { error: 'Unknown error occurred while processing RSS feed' };
    }
}, {
    query: t.Object({
        url: t.String(),
        type: t.Optional(t.Union([t.Literal('latest'), t.Literal('oldest')])),
        count: t.Optional(t.Number()),
        step: t.Optional(t.Number())
    })
});

export default app;

