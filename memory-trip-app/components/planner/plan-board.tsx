"use client";

import { useEffect, useState } from "react";
import type { PlanItemDTO } from "@/features/plan/types";
import { useT } from "@/components/i18n/locale-provider";
import type { Choice } from "@/components/ui/fields";
import { useOpenForm } from "@/components/ui/use-open-form";
import { AddForm, EditForm, type DayChoice, type PlanAction } from "./plan-form";
import { AddLink, BookedStop, PlanLine, timetable, type BookedLine } from "./plan-line";

/** A line of the plan, or a booking that stands among them. */
export type PlanRow = (PlanItemDTO & { date?: string }) | BookedLine;
const isBooked = (row: PlanRow): row is BookedLine => "href" in row;

/** One day, the ideas, or what has no day of the trip. All words arrive translated. */
export type PlanSection = {
  /** The day, "ideas", "outside" or "booked". */
  key: string;
  /** The day of a line that is added here, null for an idea. Missing: nothing can be added. */
  day?: string | null;
  label: string;
  hint?: string;
  isToday?: boolean;
  items: PlanRow[];
};

export type PlanActions = { create: PlanAction; update: PlanAction; remove: PlanAction };

/** At most one form is open. For a line it remembers where that line was. */
type Open = { form: "add"; section: string } | { form: "edit"; section: string; id: string; index: number };

/** Says what became of a line that is no longer in its place. */
type Note = { section: string; index: number; text: string };

const NOTE_ID = "plan-note";
const lineId = (id: string) => `line-${id}`;
const addId = (section: string) => `add-${section}`;

function openFromAddress(sections: PlanSection[], adding?: string, editing?: string): Open | null {
  if (adding && sections.some((s) => s.key === adding && s.day !== undefined)) return { form: "add", section: adding };
  for (const { key, items } of sections) {
    const index = items.findIndex((item) => !isBooked(item) && item.id === editing);
    if (editing && index >= 0) return { form: "edit", section: key, id: editing, index };
  }
  return null;
}

/** The sections of the plan with their forms. The links that open a form have an address of their own, so they
 *  also work while the JavaScript of the page has not loaded. */
export function PlanBoard({
  tripId,
  sections,
  dayChoice,
  places,
  actions,
  adding,
  editing,
}: {
  tripId: string;
  sections: PlanSection[];
  dayChoice: DayChoice;
  /** Those of the trip, then the wish list. */
  places: Choice[];
  actions: PlanActions;
  adding?: string;
  editing?: string;
}) {
  const t = useT();
  const { list, open, unsaved, show, switchTo } = useOpenForm(() => openFromAddress(sections, adding, editing));
  const [note, setNote] = useState<Note | null>(null);
  const [focus, setFocus] = useState<{ id: string } | null>(null);

  // The element that had the focus is gone together with the form.
  useEffect(() => {
    if (focus) document.getElementById(focus.id)?.focus();
  }, [focus]);

  const close = (focusId: string) => {
    show(null);
    setFocus({ id: focusId });
  };

  const openLink = (next: Open) => (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return; // a new tab is the browser's business
    event.preventDefault();
    if (switchTo(next)) setNote(null);
  };

  const renderItem = (section: PlanSection, item: PlanRow, index: number) => {
    if (isBooked(item)) {
      return (
        <li key={item.key}>
          <BookedStop line={item} />
        </li>
      );
    }
    if (open?.form !== "edit" || open.id !== item.id) {
      const onOpen = openLink({ form: "edit", section: section.key, id: item.id, index });
      return (
        <li key={item.id}>
          <PlanLine item={item} t={t} onOpen={onOpen} />
        </li>
      );
    }
    /** The line has left its place: a sentence there says why, and takes the focus. */
    const leave = (text: string) => {
      setNote({ section: section.key, index, text });
      close(NOTE_ID);
    };
    return (
      <li key={item.id}>
        <EditForm
          update={actions.update}
          remove={actions.remove}
          item={item}
          dayChoice={dayChoice}
          places={places}
          unsaved={unsaved}
          onSaved={({ title, day }) => {
            const target = sections.find((other) => other.day === day);
            if (!target || target.key === section.key) close(lineId(item.id));
            else leave(t("plan.moved", { title, section: target.label }));
          }}
          onDeleted={() => leave(t("planner.deleted"))}
          onClose={() => close(lineId(item.id))}
        />
      </li>
    );
  };

  const noteText = note && (
    <div className={timetable}>
      <p id={NOTE_ID} tabIndex={-1} className="col-start-3 py-2 text-[0.9375rem] text-soft">
        {note.text}
      </p>
    </div>
  );
  // It was the last line of a section that is only there while it has lines.
  const noteIsHomeless = note && !sections.some((section) => section.key === note.section);

  return (
    <div ref={list}>
      {noteIsHomeless && <div className="mb-4">{noteText}</div>}
      {sections.map((section, i) => {
        const rows = section.items.map((item, index) => renderItem(section, item, index));
        if (note?.section === section.key) rows.splice(note.index, 0, <li key={NOTE_ID}>{noteText}</li>);
        const List = section.day ? "ol" : "ul"; // ideas have no order yet
        return (
          // The link to today goes here, with the focus.
          <section
            key={section.key}
            {...(section.isToday && { id: "today", tabIndex: -1 })}
            aria-labelledby={`plan-${section.key}`}
            className="relative pb-8"
          >
            {section.day && <Track last={!sections[i + 1]?.day} />}
            <div className={timetable}>
              <Station day={section.day} isToday={section.isToday} />
              <h2 id={`plan-${section.key}`} className="col-start-3 flex flex-wrap gap-x-3 text-xl leading-6 font-semibold">
                {section.label}
                {section.isToday && <span className="text-accent"> {t("plan.today")}</span>}
              </h2>
              {section.hint && <p className="col-start-3 mt-1 text-[0.9375rem] text-soft">{section.hint}</p>}
              {rows.length === 0 && (
                <p className="col-start-3 mt-1 text-[0.9375rem] text-soft">
                  {t(section.day ? "plan.emptyDay" : "plan.ideas.empty")}
                </p>
              )}
            </div>
            {rows.length > 0 && <List className="mt-1">{rows}</List>}
            {section.day !== undefined &&
              (open?.form === "add" && open.section === section.key ? (
                <AddForm
                  action={actions.create}
                  tripId={tripId}
                  day={section.day}
                  label={`${t("plan.add")}: ${section.label}`}
                  dayChoice={section.day === null && !Array.isArray(dayChoice) ? dayChoice : undefined}
                  places={places}
                  unsaved={unsaved}
                  onClose={() => close(addId(section.key))}
                />
              ) : (
                <AddLink
                  id={addId(section.key)}
                  section={section.key}
                  sectionLabel={section.label}
                  t={t}
                  onOpen={openLink({ form: "add", section: section.key })}
                />
              ))}
          </section>
        );
      })}
    </div>
  );
}

/** The line of the trip: from this day to the next one, or to the last stop that is still open. */
function Track({ last }: { last: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`absolute top-3 left-[4.125rem] w-1.5 -translate-x-1/2 bg-[var(--line)] sm:left-[4.625rem] ${
        last ? "bottom-12" : "-bottom-3"
      }`}
    />
  );
}

/** A day is a station on the line, today is a filled one. Ideas and leftovers have no place on it. */
function Station({ day, isToday }: Pick<PlanSection, "day" | "isToday">) {
  if (!day) return null;
  return (
    <span
      aria-hidden="true"
      className={`relative col-start-2 h-6 w-6 rounded-full border-[5px] border-[var(--line)] ${
        isToday ? "bg-[var(--line)]" : "bg-paper"
      }`}
    />
  );
}
