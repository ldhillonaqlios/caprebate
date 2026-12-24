/** THE PAGE WHERE A PERSON FILES WHAT THEIR CLAUDE SORTED. Phase 172, 24 December 2026. The rules are in filing.ts. */
import type { FiledLine, Filing } from '../../core/index.ts';
import { h, localWhen, page, raw, savedMessage, type Safe } from '../../shared/index.ts';
import { earlyQuestions } from '../claims/index.ts';
import { FILING_PATH, placeValue, type ClientPlaces } from './filing.ts';
import { CONNECT_PATH } from './pages.ts';

type Questions = Parameters<typeof earlyQuestions>[0];
export type FilingView = {
  readonly filing: Filing; readonly clients: readonly ClientPlaces[]; readonly types: readonly { readonly code: string; readonly label: string }[];
  /** The one question some documents need answered, for a client's documents. */
  readonly questions: (client_id: string) => Questions;
  /** Clients not on the list yet, for a plan that has the wrong one. */
  readonly others: readonly { readonly id: string; readonly name: string }[]; readonly added: string | null; readonly done: string | null;
};

const ACCEPT = '.pdf,.png,.jpg,.jpeg,.docx,.xlsx';
const DONE: Readonly<Record<string, string>> = { filed: 'Filed.', left: 'Left out. It was not filed.' };

function where(v: FilingView, l: FiledLine): string {
  const c = v.clients.find((x) => x.id === l.line.client_id);
  const p = l.line.place === null ? undefined : c?.places.find((x) => x.value === placeValue(l.line.place as NonNullable<typeof l.line.place>));
  return c === undefined ? 'a client you cannot open' : `${c.name}, ${p?.label ?? 'the whole company'}`;
}

function waitingLine(v: FilingView, l: FiledLine): Safe {
  const id = `d${String(l.n)}`;
  const at = `${FILING_PATH}/${v.filing.id}/${String(l.n)}`;
  const chosen = l.line.place === null || l.line.client_id === null ? '' : `${l.line.client_id}/${placeValue(l.line.place)}`;
  const known = v.clients.some((c) => c.places.some((p) => `${c.id}/${p.value}` === chosen));
  const asked = l.line.client_id === null ? [] : v.questions(l.line.client_id) ?? [];
  const choose = !known || !v.types.some((t) => t.code === l.line.type_code);
  return h`<section class="card" id="${id}">
    <h3 class="filename">${l.line.file} ${choose ? h`<span class="badge b-warn">You choose</span>` : raw('')}</h3>
    ${l.line.reason === '' ? raw('') : h`<p>Claude says: ${l.line.reason}</p>`}
    <form method="post" action="${at}" enctype="multipart/form-data" class="uploadbox" data-pieces data-filing-line data-file="${l.line.file}">
      <input type="hidden" name="file_name" value="">
      <label class="fl" for="${id}-place">Where does it go?</label>
      <select class="fi" id="${id}-place" name="place" required><option value="">Choose where it goes</option>
        ${v.clients.map((c) => h`<optgroup label="${c.name}">${c.places.map((p) => h`<option value="${c.id}/${p.value}"${`${c.id}/${p.value}` === chosen ? raw(' selected') : raw('')}>${p.label} (${c.name})</option>`)}</optgroup>`)}</select>
      <label class="fl" for="${id}-type">What is it?</label>
      <select class="fi" id="${id}-type" name="type_code" required><option value="">Choose what it is</option>
        ${v.types.map((t) => h`<option value="${t.code}"${t.code === l.line.type_code ? raw(' selected') : raw('')}>${t.label}</option>`)}</select>
      <p><label class="tickbox"><input type="checkbox" name="shown_to_client" value="yes"> Let the client see this file</label></p>
      ${asked.length === 0 ? raw('') : h`<details><summary>A question for some kinds of document</summary>${earlyQuestions(asked, `${id}-q`)}</details>`}
      <label class="fl" for="${id}-file">The file</label>
      <input class="fi" id="${id}-file" type="file" name="file" required accept="${ACCEPT}">
      <p><label class="tickbox"><input type="checkbox" name="other_name" value="yes"> The file has a different name</label></p>
      <p class="help" data-line-note role="status"></p>
      <button type="submit">File this one</button>
    </form>
    <form method="post" action="${at}/leave-out"><button class="linkish" type="submit">Leave it out</button></form>
  </section>`;
}

export function filingPage(nav: Safe, v: FilingView): string {
  const waiting = v.filing.lines.filter((l) => l.state === 'WAITING' || l.state === 'SENDING');
  const filed = v.filing.lines.filter((l) => l.state === 'FILED');
  const left = v.filing.lines.filter((l) => l.state === 'LEFT_OUT');
  const said = v.done === null ? undefined : DONE[v.done];
  return page({
    title: 'File your documents', nav, wide: true,
    body: h`<h1>${waiting.length === 0 ? 'All done' : 'File your documents'}</h1>
      ${said === undefined ? raw('') : savedMessage(said)}
      ${waiting.length === 0 ? h`<p>Go back to Claude and say it is done.</p>` : h`
      <p>Your Claude read these and worked out where each one goes. <strong>Nothing is filed until you confirm.</strong> Check every line and change any that is wrong.</p>
      <section class="pblock" id="filing-drop" hidden>
        <h2>Put all the files in</h2>
        <label class="dropzone" for="filing-files"><span class="dropwords">Drop all the files here, or tap to choose them</span>
          <input id="filing-files" type="file" multiple accept="${ACCEPT}"></label>
        <div id="filing-ask"></div>
        <p id="filing-say" role="status"></p>
        <button class="cta" type="button" id="filing-confirm">Confirm and file them</button>
      </section>
      <h2>Check each document</h2>
      ${waiting.map((l) => l.state === 'WAITING' ? waitingLine(v, l) : h`<section class="card"><h3 class="filename">${l.line.file}</h3><p>This one is being filed now. Open this page again in a moment.</p></section>`)}
      <section class="pblock"><h2>Is the right client missing?</h2>
        ${v.added === null ? raw('') : h`<p class="ok">${v.added} is now in the lists above.</p>`}
        <p>Add them to the lists before you change anything above. This opens the page again.</p>
        <form method="get" action="${FILING_PATH}/${v.filing.id}"><label class="fl" for="filing-client">Client</label>
          <select class="fi" id="filing-client" name="client">${v.others.map((o) => h`<option value="${o.id}">${o.name}</option>`)}</select>
          <button type="submit">Add this client</button></form></section>
      <p class="help">Each file has the same checks as any upload. This page works until ${localWhen(v.filing.expires_at)}, and a little longer each time a file goes in.</p>`}
      ${filed.length === 0 ? raw('') : h`<h2>Filed</h2><ul>${filed.map((l) => h`<li><a href="/staff/documents/${l.document_id ?? ''}">${l.line.file}</a>: ${where(v, l)}.${l.line.note === undefined ? '' : ` ${l.line.note}`}</li>`)}</ul>`}
      ${left.length === 0 ? raw('') : h`<h2>Left out</h2><ul>${left.map((l) => h`<li>${l.line.file}</li>`)}</ul>`}
      <p><a href="${CONNECT_PATH}">Go to Connect Claude</a></p>
      ${v.filing.lines.some((l) => l.state === 'WAITING') ? h`<script src="/assets/claude-documents.js" defer></script>` : raw('')}`,
  });
}

/** There is no such list for this person, now. */
export function noFilingPage(nav: Safe): string {
  return page({ title: 'Nothing to file', nav, body: h`<h1>Nothing to file here</h1>
    <p>This list has run out of time, or it was made for another login. Ask Claude to make it again.</p><p><a class="btn" href="${CONNECT_PATH}">Go to Connect Claude</a></p>` });
}
