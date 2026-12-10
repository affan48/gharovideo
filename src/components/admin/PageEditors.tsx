"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { DndContext, PointerSensor, KeyboardSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { AutoForm, Badge, Button, Card, ConfirmButton, Input, Label, Select, Toggle, useAction } from "./ui";
import { sectionFields } from "./sectionFields";
import { addSection, createPage, deletePage, deleteSection, duplicateSection, publishPage, publishSection, reorderSections, restoreRevision, saveSectionDraft, updatePage } from "@/app/admin/actions/content";
import { SECTION_TYPES, SECTION_TYPE_LABEL, type SectionContent, type SectionType } from "@/lib/content/schema";

export function CreatePageForm() {
  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const { pending, exec } = useAction();
  const router = useRouter();
  return (
    <Card title="Create an additional page">
      <form
        className="grid gap-3 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          exec(() => createPage({ title, slug }), { onOk: (r) => r.ok && r.data && router.push(`/admin/pages/${(r.data as { id: string }).id}`) });
        }}
      >
        <div>
          <Label htmlFor="np-title">Title</Label>
          <Input
            id="np-title"
            value={title}
            onChange={(e) => {
              setTitle(e.target.value);
              setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""));
            }}
            required
          />
        </div>
        <div>
          <Label htmlFor="np-slug">URL slug</Label>
          <Input id="np-slug" value={slug} onChange={(e) => setSlug(e.target.value)} pattern="[a-z0-9]+(-[a-z0-9]+)*" required />
        </div>
        <Button className="self-end" disabled={pending}>
          Create
        </Button>
      </form>
    </Card>
  );
}

export function PageSettingsForm({ page }: { page: { id: string; title: string; slug: string; status: "draft" | "published"; is_system: boolean } }) {
  const router = useRouter();
  const { exec } = useAction();
  return (
    <AutoForm
      initial={{ title: page.title, slug: page.slug, status: page.status }}
      specs={[
        { name: "title", label: "Page title", type: "text" },
        { name: "slug", label: "URL slug", type: "text", disabled: page.is_system, hint: page.is_system ? "Core page URLs are fixed." : "Changing it creates a 308 redirect from the old URL." },
        ...(page.is_system ? [] : [{ name: "status", label: "Visibility", type: "select" as const, options: [{ value: "draft", label: "Draft (hidden)" }, { value: "published", label: "Published" }] }]),
      ]}
      save={(v) => updatePage(page.id, v as { title: string; slug: string; status: "draft" | "published" })}
      extraActions={() =>
        !page.is_system && (
          <ConfirmButton label="Delete this page and all its sections?" onConfirm={() => exec(() => deletePage(page.id), { onOk: () => router.push("/admin/pages") })}>
            Delete page
          </ConfirmButton>
        )
      }
    />
  );
}

type Row = { id: string; key: string; type: SectionType; visible: boolean; dirty: boolean; published: boolean; headline: string };

function SortableRow({ row, onToggle, onDuplicate, onDelete }: { row: Row; onToggle: (v: boolean) => void; onDuplicate: () => void; onDelete: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: row.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={`flex flex-wrap items-center gap-3 border-b border-slate-100 bg-white px-3 py-3 last:border-0 ${isDragging ? "relative z-10 shadow-lg" : ""}`}>
      <button type="button" {...attributes} {...listeners} className="cursor-grab px-1 text-slate-400 hover:text-slate-700" aria-label={`Reorder ${row.key}`}>
        ⠿
      </button>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">
          {SECTION_TYPE_LABEL[row.type] ?? row.type} <span className="font-mono text-[11px] text-slate-400">#{row.key}</span>
        </p>
        <p className="truncate text-xs text-slate-500">{row.headline || "—"}</p>
      </div>
      <div className="flex items-center gap-2">
        {!row.published && <Badge tone="amber">Never published</Badge>}
        {row.published && row.dirty && <Badge tone="amber">Draft changes</Badge>}
        {row.published && !row.dirty && <Badge tone="green">Live</Badge>}
        <Toggle checked={row.visible} onChange={onToggle} label={row.visible ? "Visible" : "Hidden"} />
        <Link href={`/admin/sections/${row.id}`} className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50">
          Edit
        </Link>
        <Button type="button" size="sm" variant="ghost" onClick={onDuplicate}>
          Duplicate
        </Button>
        <ConfirmButton label="Delete this section? This cannot be undone." onConfirm={onDelete}>
          Delete
        </ConfirmButton>
      </div>
    </li>
  );
}

export function SectionList({ pageId, rows: initial, previewPath }: { pageId: string; rows: Row[]; previewPath: string }) {
  const [rows, setRows] = useState(initial);
  const [changed, setChanged] = useState(false);
  const [newType, setNewType] = useState<SectionType>("richText");
  const [newKey, setNewKey] = useState("");
  const { pending, exec } = useAction();
  const sensors = useSensors(useSensor(PointerSensor), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = rows.findIndex((r) => r.id === e.active.id);
    const to = rows.findIndex((r) => r.id === e.over!.id);
    setRows(arrayMove(rows, from, to));
    setChanged(true);
  };
  return (
    <Card
      title="Sections"
      actions={
        <div className="flex gap-2">
          <a href={`/api/preview?path=${encodeURIComponent(previewPath)}`} target="_blank" className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-50">
            Preview draft ↗
          </a>
          <Button size="sm" disabled={pending} onClick={() => exec(() => publishPage(pageId))}>
            Publish all changes
          </Button>
        </div>
      }
    >
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={rows.map((r) => r.id)} strategy={verticalListSortingStrategy}>
          <ul className="-mx-5 -mt-5 border-b border-slate-100">
            {rows.map((r) => (
              <SortableRow
                key={r.id}
                row={r}
                onToggle={(v) => {
                  setRows(rows.map((x) => (x.id === r.id ? { ...x, visible: v } : x)));
                  setChanged(true);
                }}
                onDuplicate={() => exec(() => duplicateSection(r.id))}
                onDelete={() => exec(() => deleteSection(r.id), { onOk: () => setRows(rows.filter((x) => x.id !== r.id)) })}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      {changed && (
        <div className="mt-4 flex items-center justify-between rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Order/visibility changed.
          <Button size="sm" disabled={pending} onClick={() => exec(() => reorderSections(pageId, rows.map((r) => ({ id: r.id, visible: r.visible }))), { onOk: () => setChanged(false) })}>
            Save as draft
          </Button>
        </div>
      )}
      <form
        className="mt-5 grid gap-3 border-t border-slate-100 pt-5 sm:grid-cols-[1fr_1fr_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          exec(() => addSection(pageId, newType, newKey || `${newType}-${Date.now().toString(36).slice(-4)}`));
        }}
      >
        <div>
          <Label htmlFor="ns-type">Add section</Label>
          <Select id="ns-type" value={newType} onChange={(e) => setNewType(e.target.value as SectionType)} options={SECTION_TYPES.filter((t) => !["hero", "connectivity"].includes(t)).map((t) => ({ value: t, label: SECTION_TYPE_LABEL[t] }))} />
        </div>
        <div>
          <Label htmlFor="ns-key" hint="Internal id, e.g. 'testimonials'">
            Key
          </Label>
          <Input id="ns-key" value={newKey} onChange={(e) => setNewKey(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""))} />
        </div>
        <Button variant="secondary" className="self-end" disabled={pending}>
          Add
        </Button>
      </form>
    </Card>
  );
}

export function SectionEditor({ id, type, content, previewPath }: { id: string; type: SectionType; content: SectionContent; previewPath: string }) {
  const { pending, exec } = useAction();
  const [device, setDevice] = useState<"desktop" | "tablet" | "mobile" | null>(null);
  const [frameKey, setFrameKey] = useState(0);
  const widths = { desktop: 1280, tablet: 820, mobile: 390 };
  return (
    <div className="space-y-6">
      <Card title="Content" actions={<span className="text-xs text-slate-500">Changes are saved as a draft until you publish.</span>}>
        <AutoForm
          initial={content as unknown as Record<string, unknown>}
          specs={sectionFields(type)}
          submitLabel="Save draft"
          save={(v) => saveSectionDraft(id, v)}
          afterSave={() => setFrameKey((k) => k + 1)}
          extraActions={(v) => (
            <>
              <Button type="button" variant="secondary" onClick={() => setDevice(device ? null : "desktop")}>
                {device ? "Hide preview" : "Preview"}
              </Button>
              {/* saves the form first, so unsaved edits (e.g. a just-uploaded video) are never lost on publish */}
              <Button
                type="button"
                variant="secondary"
                disabled={pending}
                onClick={() =>
                  exec(async () => {
                    const saved = await saveSectionDraft(id, v);
                    if (!saved.ok) return saved;
                    setFrameKey((k) => k + 1);
                    return publishSection(id);
                  })
                }
              >
                Save &amp; publish
              </Button>
            </>
          )}
        />
      </Card>
      {device && (
        <Card
          title="Draft preview"
          actions={
            <div className="flex gap-1">
              {(["desktop", "tablet", "mobile"] as const).map((d) => (
                <Button key={d} size="sm" variant={device === d ? "primary" : "ghost"} onClick={() => setDevice(d)}>
                  {d}
                </Button>
              ))}
              <a href={`/api/preview?path=${encodeURIComponent(previewPath)}`} target="_blank" className="px-2 text-xs leading-8 text-slate-600 hover:underline">
                Open ↗
              </a>
            </div>
          }
        >
          <p className="mb-3 text-xs text-slate-500">Save the draft to refresh the preview. Only signed-in staff can see drafts.</p>
          <div className="overflow-x-auto rounded border border-slate-200 bg-slate-100 p-3">
            <iframe key={frameKey} title="Draft preview" src={`/api/preview?path=${encodeURIComponent(previewPath)}`} className="mx-auto block h-[70vh] rounded bg-white shadow" style={{ width: widths[device] }} />
          </div>
        </Card>
      )}
    </div>
  );
}

export function RevisionList({ revisions }: { revisions: { id: string; created_at: string; note: string; author: string }[] }) {
  const { pending, exec } = useAction();
  if (!revisions.length) return <p className="text-sm text-slate-500">No published revisions yet.</p>;
  return (
    <ul className="divide-y divide-slate-100 text-sm">
      {revisions.map((r) => (
        <li key={r.id} className="flex items-center justify-between gap-3 py-2">
          <span>
            {new Date(r.created_at).toLocaleString("en-GB")} <span className="text-slate-500">· {r.author || "—"}</span> {r.note && <span className="text-slate-400">· {r.note}</span>}
          </span>
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => exec(() => restoreRevision(r.id))}>
            Restore to draft
          </Button>
        </li>
      ))}
    </ul>
  );
}
