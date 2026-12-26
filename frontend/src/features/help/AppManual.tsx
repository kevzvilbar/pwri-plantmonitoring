import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';

import React from 'react';
import { BookReader } from '@/components/manual/BookReader';
import { BOOK_PARTS } from '@/components/manual/bookChapters';

const ALL_MANUAL_CHAPTERS = BOOK_PARTS.flatMap((p) => p.chapters);

function AppManual() {
  const [bookOpen, setBookOpen] = useState(false);
  const [initialChapterId, setInitialChapterId] = useState<string | undefined>(undefined);
  const [query, setQuery] = useState('');

  // /help?chapter=<id> (what "Copy chapter link" produces) opens the book at
  // that chapter. An unknown id is ignored and the page shows as usual.
  const [searchParams] = useSearchParams();
  const linkedChapter = searchParams.get('chapter');
  useEffect(() => {
    if (linkedChapter && ALL_MANUAL_CHAPTERS.some((c) => c.id === linkedChapter)) {
      setInitialChapterId(linkedChapter);
      setBookOpen(true);
    }
  }, [linkedChapter]);

  const openAt = (chapterId?: string) => {
    setInitialChapterId(chapterId);
    setBookOpen(true);
  };

  const q = query.trim().toLowerCase();
  const groups = BOOK_PARTS.map((group) => ({
    ...group,
    chapters: group.chapters.filter(
      (c) =>
        !q || [group.part, c.title, c.dek, String(c.number)].some((text) => text.toLowerCase().includes(q)),
    ),
  })).filter((group) => group.chapters.length);
  const count = groups.reduce((n, group) => n + group.chapters.length, 0);
  return (
    <div className="mx-auto space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Input
          type="search"
          aria-label="Search chapters"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search chapters"
          className="min-w-0 basis-60 flex-1 h-11 text-base bg-card"
        />
        <button
          type="button"
          onClick={() => openAt()}
          className="min-h-11 rounded-md px-4 text-sm font-medium bg-primary text-primary-foreground"
        >
          Open manual
        </button>
      </div>
      <p role="status" className="text-sm text-muted-foreground">
        {count} {count === 1 ? 'chapter' : 'chapters'}
        {q && ' found'}
      </p>
      {!count && (
        <div className="rounded-lg border bg-card p-5 text-sm">
          Try another search or
          <button type="button" className="min-h-11 px-2 underline text-primary" onClick={() => setQuery('')}>
            show all chapters
          </button>
        </div>
      )}
      <div className="grid items-start gap-4 lg:grid-cols-2">
        {groups.map((group) => (
          <section key={group.part} className="min-w-0 overflow-hidden rounded-lg border bg-card">
            <h2 className="border-b bg-muted/40 px-4 py-3 font-semibold">{group.part}</h2>
            <ul className="divide-y">
              {group.chapters.map((chapter) => (
                <li key={chapter.id}>
                  <button
                    type="button"
                    onClick={() => openAt(chapter.id)}
                    className="flex min-h-11 w-full items-start gap-3 p-4 text-left text-sm hover:bg-muted/50 focus-visible:ring-inset"
                  >
                    <span className="tabular-nums text-muted-foreground">
                      {String(chapter.number).padStart(2, '0')}
                    </span>
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="block font-medium text-primary">{chapter.title}</span>
                      <span className="mt-1 block text-muted-foreground">{chapter.dek}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      <BookReader open={bookOpen} onOpenChange={setBookOpen} initialChapterId={initialChapterId} />
    </div>
  );
}

export { AppManual };
