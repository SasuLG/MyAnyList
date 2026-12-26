import { getIdsMangas } from "@/bdd/requests/admin-manga.request";
import { importManga } from "@/bdd/requests/admin-manga.request";
import { ServerError } from "@/lib/api/response/server.response";
export const maxDuration = 60; // This function can run for a maximum of 10 seconds

function toSlug(str: string) {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-");
}

function extractChapterNumbers(html: string): number[] {
  // 1. Reconstituer le flux RSC de Next.js en déséchappant les chaînes
  let rscData = "";
  for (const m of html.matchAll(/self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g)) {
    try {
      rscData += JSON.parse(m[1]);
    } catch {
      // ignorer les chunks non conformes
    }
  }

  // 2. Récupérer l'ID de référence des chapitres (ex: "chapters":"$@4b" -> "4b")
  const refMatch = rscData.match(/"chapters":"\$@([a-z0-9]+)"/i);
  if (refMatch) {
    const chunkId = refMatch[1];
    const arrayMatch = rscData.match(
      new RegExp(`(?:^|\\n)${chunkId}:(\\[[^\\n]*\\])(?:\\n|$)`)
    );
    if (arrayMatch) {
      try {
        const chapters = JSON.parse(arrayMatch[1]) as Array<{ number?: string }>;
        return chapters
          .map((c) => Number(c.number))
          .filter((n) => !Number.isNaN(n));
      } catch {
        // fallback ci-dessous si besoin
      }
    }
  }

  // 3. Fallback RegExp si le format diffère
  return [
    ...html.matchAll(
      /\\"number\\":\\"(\d+(?:\.\d+)?)\\",\\"title\\":\\".*?\\",\\"updatedAt\\":\\"[^"]*\\",\\"previewImage\\":/g
    ),
  ].map((m) => Number(m[1]));
}

async function getDernierChapitreFromManga(manga: any): Promise<number | null> {
  const candidates: string[] = [];

  if (manga.title_english) {
    candidates.push(manga.title_english);
  }

  if (Array.isArray(manga.synonyms)) {
    for (const syn of manga.synonyms) {
      if (syn?.name) {
        candidates.push(syn.name.replace(/'/g, ""));
      }
    }
  }

  for (let name of candidates) {
    
    if (name === "Hero Killer") {
      name = "Hero Killer 2";
    }

    const slug = toSlug(name);
    const url = `https://aniverse.fr/manga/${slug}`;
    if(!slug) continue;

    console.log(url)
    try {
      const response = await fetch(url, {
        headers: {
          "User-Agent": "Mozilla/5.0",
        },
        cache: "no-store",
      });

      if (!response.ok) continue;

      const html = await response.text();
      // const matches = [
      //   ...html.matchAll(
      //     /\\"number\\":\\"(\d+(?:\.\d+)?)\\",\\"title\\":\\"[^"]*\\",\\"updatedAt\\":\\"[^"]*\\",\\"previewImage\\":\\"https:\/\/cdn\.onefy\.me\/t\/manga\/[^"]*chapter-thumbs/g
      //     // /<span\b[^>]*class=["'][^"']*\bwhitespace-nowrap\s+text-sm\s+font-semibold\s[^"']*["'][^>]*>\s*chapitre\s+(\d+(?:\.\d+)?)/gi
      //   )
      // ];

      const numbers = extractChapterNumbers(html);
      if (!numbers.length) continue;

      const chapitre = Math.max(...numbers);
      console.log(`Dernier chapitre trouvé pour ${name}: ${chapitre}`);
      return chapitre;


      // console.log("Chapitres trouvés :", matches.map(m => m[1]));

      // if (!matches.length) continue;

      // const chapitre = Math.max(...matches.map(m => Number(m[1])));

      // console.log(`Dernier chapitre trouvé pour ${name}: ${chapitre}`);

      // return chapitre;
    } catch {
      continue;
    }
  }

  return null;
}
/**
 * Route : /api/admin/manga/import
 * METHOD : POST
 * 
 * Route de l'api pour insérer une nouvelle série dans la base de données.
 * 
 * @returns {Response} La réponse de la requête de modification.
 * @params {any} [token, name] - Le paramètre dynamique de la route de l'api.
 * @returns {Response} La réponse de la requête.
 */
export async function POST(req: Request, context: any): Promise<Response> {
    try {
        const mangaData = await req.json();

        if(mangaData.chapters === undefined || mangaData.chapters === null) mangaData.chapters = await getDernierChapitreFromManga(mangaData);

        await importManga(mangaData);
        return new Response(JSON.stringify({ message: 'Manga importé avec succès', valid: true }), {
            headers: {
                'Content-Type': 'application/json'
            },
            status: 200
        });

    } catch (err) {
        return ServerError('POST : /api/admin/series/import', err);
    }
}


/**
 * Route : /api/admin/manga/import
 * METHOD : GET
 *
 * Route de l'api pour récupérer l'id des mangas importés.
 *
 * @returns {Response} La réponse de la requête de récupération.
 * @params {any} [token, name] - Le paramètre dynamique de la route de l'api.
 * @returns {Response} La réponse de la requête.
 */
export async function GET(req: Request, context: any): Promise<Response> {
    try {
        const ids = await getIdsMangas();
        if(!ids || ids.length <= 0) {
            return new Response(JSON.stringify({ message: 'Aucun manga à importer' }), {
                headers: {
                    'Content-Type': 'application/json'
                },
                status: 400
            });
        }
        return new Response(JSON.stringify(ids), {
            headers: {
                'Content-Type': 'application/json'
            },
            status: 200
        });

    } catch (err) {
        return ServerError('GET : /api/amdin/series/import', err);
    }
}