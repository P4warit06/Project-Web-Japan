"use client";

import { useEffect, useState } from "react";
import { initialPlanState, type PlanFormState, type PlanItemDTO } from "@/features/plan/types";
import { useT } from "@/components/i18n/locale-provider";
import { buttonClass } from "@/components/ui/button";
import { useFormAction } from "@/components/ui/use-save";
import { AddForm, EditForm, type DayChoice, type PlanAction } from "./plan-form";
import { AddLink, PlanLine, timetable } from "./plan-line";

/** One day, the ideas, or the lines whose day the trip no longer has. All words arrive translated. */
export type PlanSection = {
  /** The day, "ideas" or "outside". */
  key: string;
  /** The day of a line that is added here, null for an idea. Missing: nothing can be added. */
  day?: string | null;
  label: string;
  hint?: string;
  isToday?: boolean;
  items: (PlanItemDTO & { date?: string })[];
};

export type PlanActions = { create: PlanAction; update: PlanAction; remove: PlanAction };

/** At most one form is open. For a line it remembers where that line was, and what the last answers of the
 *  server were then: those belong to an earlier line. */
type Open =
  | { form: "add"; section: string }
  | { form: "edit"; section: string; id: string; index: number; before?: PlanFormState[] };

/** Says what became of a line that is no longer in its place. */
type Note = { section: string; index: number; text: string };

const NOTE_ID = "plan-note";
const lineId = (id: string) => `line-${id}`;
const addId = (section: string) => `add-${section}`;

function openFromAddress(sections: PlanSection[], adding?: string, editing?: string): Open | null {
  if (adding && sections.some((s) => s.key === adding && s.day !== undefined)) return { form: "add", section: adding };
  for (const { key, items } of sections) {
    const index = items.findIndex((item) => item.id === editing);
    if (index >= 0) return { form: "edit", section: key, id: items[index].id, index };
  }
  return null;
}

/** useFormAction for a form that is gone as soon as it is saved. `onSaved` runs while rendering, not in an
 *  effect, so that it also works for a page that was sent without JavaScript. */
function useSaving(action: PlanAction, onSaved: (state: PlanFormState) => void) {
  const [state, formAction] = useFormAction(action, initialPlanState);
  const [seen, setSeen] = useState<PlanFormState>(initialPlanState);
  if (state !== seen) {
    setSeen(state);
    if (state.ok) onSaved(state);
  }
  return [state, formAction] as const;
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
  places: { value: string; label: string }[];
  actions: PlanActions;
  adding?: string;
  editing?: string;
}) {
  const t = useT();
  const [open, setOpen] = useState(() => openFromAddress(sections, adding, editing));
  const [note, setNote] = useState<Note | null>(null);
  const [focus, setFocus] = useState<{ id: string } | null>(null);

  // The element that had the focus is gone together with the form.
  useEffect(() => {
    if (focus) document.getElementById(focus.id)?.focus();
  }, [focus]);

  const close = (focusId: string) => {
    setOpen(null);
    setFocus({ id: focusId });
  };
  /** The line has left its place: a sentence there says why, and takes the focus. */
  const leave = (text: string) => {
    if (open?.form !== "edit") return;
    setNote({ section: open.section, index: open.index, text });
    close(NOTE_ID);
  };

  const [updated, update] = useSaving(actions.update, ({ saved }) => {
    if (open?.form !== "edit" || !saved) return;
    const target = sections.find((section) => section.day === saved.day);
    if (!target || target.key === open.section) close(lineId(open.id));
    else leave(t("plan.moved", { title: saved.title, section: target.label }));
  });
  const [removed, remove] = useSaving(actions.remove, () => leave(t("plan.deleted")));

  const answer = (state: PlanFormState) =>
    open?.form === "edit" && open.before?.includes(state) ? initialPlanState : state;

  const show = (next: Open) => (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey) return; // a new tab is the browser's business
    event.preventDefault();
    setOpen(next);
    setNote(null);
  };
  const closeLink = (label: string, focusId: string) => (
    <a
      href="?"
      className={buttonClass("secondary")}
      onClick={(event) => {
        event.preventDefault();
        close(focusId);
      }}
    >
      {label}
    </a>
  );

  const renderItem = (section: PlanSection, item: PlanSection["items"][number], index: number) => (
    <li key={item.id}>
      {open?.form === "edit" && open.id === item.id ? (
        <EditForm
          update={update}
          remove={remove}
          state={answer(updated)}
          problem={answer(removed).formError}
          item={item}
          dayChoice={dayChoice}
          places={places}
          closeLink={closeLink(t("common.cancel"), lineId(item.id))}
        />
      ) : (
        <PlanLine
          item={item}
          t={t}
          onOpen={show({ form: "edit", section: section.key, id: item.id, index, before: [updated, removed] })}
        />
      )}
    </li>
  );

  const noteText = note && (
    <div className={timetable}>
      <p id={NOTE_ID} tabIndex={-1} className="col-start-3 py-2 text-[0.9375rem] text-soft [overflow-wrap:anywhere]">
        {note.text}
      </p>
    </div>
  );
  // It was the last line of a section that is only there while it has lines.
  const noteIsHomeless = note && !sections.some((section) => section.key === note.section);

  return (
    <>
      {noteIsHomeless && <div className="mb-4">{noteText}</div>}
      {sections.map((section, i) => {
        const rows = section.items.map((item, index) => renderItem(section, item, index));
        if (note?.section === section.key) rows.splice(note.index, 0, <li key={NOTE_ID}>{noteText}</li>);
        const List = section.day ? "ol" : "ul"; // ideas have no order yet
        return (
          <section key={section.key} aria-labelledby={`plan-${section.key}`} className="relative pb-8">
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
                  closeLink={closeLink(t("plan.done"), addId(section.key))}
                />
              ) : (
                <AddLink
                  id={addId(section.key)}
                  section={section.key}
                  sectionLabel={section.label}
                  t={t}
                  onOpen={show({ form: "add", section: section.key })}
                />
              ))}
          </section>
        );
      })}
    </>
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
