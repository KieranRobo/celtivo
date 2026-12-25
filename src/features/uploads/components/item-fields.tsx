"use client";

import { LockSimpleIcon, PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useId, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { ReviewItem } from "@/features/extraction/items/schema";
import type { Kept } from "@/features/item-editing/schema";
import { isJourney } from "@/features/trip-board/kinds";
import { generalItemCategories, type Detail } from "@/features/trip-items/schema";
import { cn } from "@/lib/utils";

type Flight = Extract<ReviewItem, { category: "flight" }>;
type General = Exclude<ReviewItem, { category: "flight" }>;
type Leg = Flight["segments"][number];
type LegEnd = Leg["departure"];

const CATEGORY_LABELS: Record<General["category"], string> = {
  stay: "Stay",
  transport: "Transport",
  food: "Food",
  activity: "Activity",
  other: "Something else",
};

const EMPTY_END: LegEnd = { airport: null, localTime: null, timeZone: null };

/**
 * Private values an item has that this person may replace or clear, but not see. `opened` is what
 * there was when the form opened, and `value` is what's still to be kept.
 */
export type HiddenValues = { opened: Kept; value: Kept; onChange: (value: Kept) => void };

/** Every field of an item, to put right what was read or change it later. */
export function ItemFields({
  item,
  hidden,
  onChange,
}: {
  item: ReviewItem;
  /** Only for an item that's on the trip. An uploader sees all of their own. */
  hidden?: HiddenValues;
  onChange: (item: ReviewItem) => void;
}) {
  const reference = (
    <HiddenField label="Booking reference" name="reference" hidden={hidden}>
      {(isReplacing) => (
        <TextField
          label="Booking reference"
          hint={isReplacing ? LEAVE_EMPTY : "hidden from the group"}
          autoFocus={isReplacing}
          value={item.reference ?? ""}
          onChange={(reference) => onChange({ ...item, reference: reference || null })}
        />
      )}
    </HiddenField>
  );
  return (
    <div className="flex flex-col gap-4 [&_input]:min-h-11 [&_select]:min-h-11 [&_textarea]:min-h-11">
      {item.category === "flight" ? (
        <FlightFields item={item} reference={reference} onChange={onChange} />
      ) : (
        <GeneralFields item={item} reference={reference} onChange={onChange} />
      )}
      <LinesField
        label="People"
        hint="one name a line"
        value={item.people}
        onChange={(people) => onChange({ ...item, people })}
      />
      <DetailsField
        legend="Details"
        value={item.details}
        onChange={(details) => onChange({ ...item, details })}
      />
      {item.category !== "flight" && (
        <DetailsField
          legend="Private details"
          hint="door codes, PINs and passwords; hidden from the group"
          value={item.privateDetails}
          onChange={(privateDetails) => onChange({ ...item, privateDetails })}
        >
          {hidden && <HiddenDetails {...hidden} />}
        </DetailsField>
      )}
      <HiddenField label="Price" name="price" hidden={hidden}>
        {(isReplacing) => (
          <TextField
            label="Price"
            hint={isReplacing ? LEAVE_EMPTY : "hidden from the group, e.g. 312.40 GBP"}
            autoFocus={isReplacing}
            value={item.price}
            onChange={(price) => onChange({ ...item, price })}
          />
        )}
      </HiddenField>
    </div>
  );
}

const LEAVE_EMPTY = "leave empty to remove it";

/** A stored value that's never sent here: says there is one, until they choose to replace it. */
function HiddenField({
  label,
  name,
  hidden,
  children,
}: {
  label: string;
  name: "reference" | "price";
  hidden?: HiddenValues;
  children: (isReplacing: boolean) => ReactNode;
}) {
  if (!hidden?.opened[name]) return children(false);
  const { value, onChange } = hidden;
  if (!value[name]) {
    return (
      <div className="flex flex-col">
        {children(true)}
        <Button
          variant="ghost"
          className="min-h-11 self-start"
          onClick={() => onChange({ ...value, [name]: true })}
        >
          Keep the hidden {label.toLowerCase()}
        </Button>
      </div>
    );
  }
  return (
    <div>
      <p className="m-0 mb-1.5 text-[16px] leading-[1.3] font-bold">
        {label}
        <span className="font-medium"> (hidden from the group)</span>
      </p>
      <HiddenValue label={label} onReplace={() => onChange({ ...value, [name]: false })} />
    </div>
  );
}

function HiddenValue({
  label,
  isNamed = false,
  onReplace,
}: {
  label: string;
  /** Whether to say which value it is, when nothing above it does. */
  isNamed?: boolean;
  onReplace: () => void;
}) {
  return (
    <div className="flex min-h-11 items-center justify-between gap-3 rounded-control border border-neutral-300 bg-neutral-200 pr-1.5 pl-3.5 text-[15px] text-neutral-700">
      <span className="flex min-w-0 items-center gap-2">
        <LockSimpleIcon size={16} className="shrink-0" aria-hidden />
        {isNamed ? `${label}: hidden` : "Hidden"}
      </span>
      <Button
        variant="ghost"
        className="min-h-11 px-3"
        aria-label={`Change ${label.toLowerCase()}`}
        onClick={onReplace}
      >
        Change
      </Button>
    </div>
  );
}

function HiddenDetails({ value, onChange }: HiddenValues) {
  const set = (index: number, replacement: string | null) =>
    onChange({
      ...value,
      privateDetails: value.privateDetails.map((detail) =>
        detail.index === index ? { ...detail, value: replacement } : detail,
      ),
    });
  return value.privateDetails.map(({ index, kind, value: replacement }) =>
    replacement === null ? (
      <HiddenValue key={index} label={kind} isNamed onReplace={() => set(index, "")} />
    ) : (
      <div key={index} className="flex flex-col">
        <TextField
          label={`New ${kind === "Wifi" || kind === "PIN" ? kind : kind.toLowerCase()}`}
          hint={LEAVE_EMPTY}
          autoFocus
          value={replacement}
          onChange={(typed) => set(index, typed)}
        />
        <Button variant="ghost" className="min-h-11 self-start" onClick={() => set(index, null)}>
          Keep the hidden one
        </Button>
      </div>
    ),
  );
}

function GeneralFields({
  item,
  reference,
  onChange,
}: {
  item: General;
  reference: ReactNode;
  onChange: (item: General) => void;
}) {
  const id = useId();
  const set = (changes: Partial<General>) => onChange({ ...item, ...changes });
  return (
    <>
      <TextField label="Title" value={item.title} onChange={(title) => set({ title })} />
      <Row>
        <Field label="Type" htmlFor={id}>
          <Select
            id={id}
            value={item.category}
            onChange={(event) => set({ category: event.target.value as General["category"] })}
          >
            {generalItemCategories.map((category) => (
              <option key={category} value={category}>
                {CATEGORY_LABELS[category]}
              </option>
            ))}
          </Select>
        </Field>
        <TextField
          label="Kind"
          hint="e.g. ferry"
          value={item.kind}
          onChange={(kind) => set({ kind })}
        />
      </Row>
      <TimeField
        label="Starts"
        value={item.startsLocal}
        onChange={(startsLocal) => set({ startsLocal })}
      />
      <TimeField label="Ends" value={item.endsLocal} onChange={(endsLocal) => set({ endsLocal })} />
      <Row>
        <ZoneField
          label="Time zone"
          value={item.timeZone}
          onChange={(timeZone) => set({ timeZone })}
        />
        <ZoneField
          label="Time zone where it ends"
          none="The same"
          value={item.endTimeZone}
          onChange={(endTimeZone) => set({ endTimeZone })}
        />
      </Row>
      {/* A hire car isn't a journey: it's picked up and taken back. */}
      {isJourney(item) ? (
        <Row isTopAligned>
          <TextField
            label="From"
            hint="place, then stop"
            value={item.location}
            onChange={(location) => set({ location })}
          />
          <TextField
            label="To"
            hint="place, then stop"
            value={item.endLocation}
            onChange={(endLocation) => set({ endLocation })}
          />
        </Row>
      ) : (
        <TextField
          label="Address or meeting point"
          value={item.location}
          onChange={(location) => set({ location })}
        />
      )}
      <Row isTopAligned>
        <TextField
          label="Booked with"
          value={item.provider}
          onChange={(provider) => set({ provider })}
        />
        {reference}
      </Row>
      <TextField
        label="Summary"
        isLong
        value={item.summary}
        onChange={(summary) => set({ summary })}
      />
    </>
  );
}

function FlightFields({
  item,
  reference,
  onChange,
}: {
  item: Flight;
  reference: ReactNode;
  onChange: (item: Flight) => void;
}) {
  const set = (changes: Partial<Flight>) => onChange({ ...item, ...changes });
  const setLeg = (changed: number, changes: Partial<Leg>) =>
    set({
      segments: item.segments.map((leg, index) =>
        index === changed ? { ...leg, ...changes } : leg,
      ),
    });
  return (
    <>
      <Row isTopAligned>
        <TextField
          label="Booked with"
          value={item.provider}
          onChange={(provider) => set({ provider })}
        />
        {reference}
      </Row>
      {item.segments.map((leg, index) => (
        <Group
          key={index}
          legend={`Flight ${index + 1}`}
          onRemove={() => set({ segments: item.segments.filter((_, at) => at !== index) })}
        >
          <Row>
            <TextField
              label="Flight number"
              value={leg.flightNumber ?? ""}
              onChange={(flightNumber) => setLeg(index, { flightNumber: flightNumber || null })}
            />
            <TextField
              label="Airline"
              value={leg.airline}
              onChange={(airline) => setLeg(index, { airline })}
            />
          </Row>
          <LegEndFields
            verb="Departs"
            value={leg.departure}
            onChange={(departure) => setLeg(index, { departure })}
          />
          <LegEndFields
            verb="Arrives"
            value={leg.arrival}
            onChange={(arrival) => setLeg(index, { arrival })}
          />
        </Group>
      ))}
      <AddButton
        onClick={() =>
          set({
            segments: [
              ...item.segments,
              { airline: "", flightNumber: null, departure: EMPTY_END, arrival: EMPTY_END },
            ],
          })
        }
      >
        Add a flight
      </AddButton>
    </>
  );
}

function LegEndFields({
  verb,
  value,
  onChange,
}: {
  verb: "Departs" | "Arrives";
  value: LegEnd;
  onChange: (value: LegEnd) => void;
}) {
  return (
    <>
      <TimeField
        label={verb}
        value={value.localTime}
        onChange={(localTime) => onChange({ ...value, localTime })}
      />
      <Row>
        <TextField
          label={verb === "Departs" ? "From" : "To"}
          hint="airport code, e.g. LHR"
          value={value.airport ?? ""}
          onChange={(airport) => onChange({ ...value, airport: airport || null })}
        />
        <ZoneField
          label="Time zone there"
          value={value.timeZone}
          onChange={(timeZone) => onChange({ ...value, timeZone })}
        />
      </Row>
    </>
  );
}

const Row = ({ children, isTopAligned }: { children: ReactNode; isTopAligned?: boolean }) => (
  <div className={cn("grid gap-4 sm:grid-cols-2", isTopAligned ? "items-start" : "items-end")}>
    {children}
  </div>
);

function Group({
  legend,
  hint,
  onRemove,
  children,
}: {
  legend: string;
  hint?: string;
  onRemove?: () => void;
  children: ReactNode;
}) {
  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-3 rounded-2xl border border-neutral-300 p-4">
      <legend className="px-1 text-[14px] text-neutral-700">
        {legend}
        {hint && <span className="text-neutral-600"> — {hint}</span>}
      </legend>
      {children}
      {onRemove && (
        <Button variant="ghost" className="min-h-11 self-start" onClick={onRemove}>
          <TrashIcon size={16} /> Remove {legend.toLowerCase()}
        </Button>
      )}
    </fieldset>
  );
}

const AddButton = ({ onClick, children }: { onClick: () => void; children: ReactNode }) => (
  <Button variant="ghost" className="min-h-11 self-start" onClick={onClick}>
    <PlusIcon size={16} /> {children}
  </Button>
);

function TextField({
  label,
  hint,
  value,
  onChange,
  isLong,
  autoFocus,
}: {
  label: string;
  hint?: string;
  value: string;
  onChange: (value: string) => void;
  isLong?: boolean;
  autoFocus?: boolean;
}) {
  const id = useId();
  const props = {
    id,
    value,
    autoFocus,
    autoComplete: "off",
    onChange: (event: { target: { value: string } }) => onChange(event.target.value),
  };
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      {isLong ? <Textarea rows={3} {...props} /> : <Input {...props} />}
    </Field>
  );
}

/** A date with an optional time, "2027-06-11T15:00" or "2027-06-11". */
function TimeField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  const [date = "", time = ""] = (value ?? "").split("T");
  const set = (date: string, time: string) =>
    onChange(date ? (time ? `${date}T${time}` : date) : null);
  return (
    <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
      <Field label={label} htmlFor={id}>
        <Input
          id={id}
          type="date"
          value={date}
          onChange={(event) => set(event.target.value, time)}
        />
      </Field>
      <Field label="Time" hint="if known" htmlFor={`${id}-time`}>
        <Input
          id={`${id}-time`}
          type="time"
          aria-label={`${label} at`}
          value={time}
          disabled={!date}
          onChange={(event) => set(date, event.target.value)}
        />
      </Field>
    </div>
  );
}

const ZONES = Intl.supportedValuesOf("timeZone");

function ZoneField({
  label,
  none = "Not known",
  value,
  onChange,
}: {
  label: string;
  none?: string;
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  // An older name for a zone, such as Asia/Calcutta, is valid but may not be listed.
  const zones = value && !ZONES.includes(value) ? [value, ...ZONES] : ZONES;
  return (
    <Field label={label} htmlFor={id}>
      <Select
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">{none}</option>
        {zones.map((zone) => (
          <option key={zone} value={zone}>
            {zone.replaceAll("_", " ")}
          </option>
        ))}
      </Select>
    </Field>
  );
}

/** Blank lines are kept while typing; the server drops them. */
function LinesField({
  label,
  hint,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  value: string[];
  onChange: (value: string[]) => void;
}) {
  const id = useId();
  return (
    <Field label={label} hint={hint} htmlFor={id}>
      <Textarea
        id={id}
        rows={Math.max(value.length, 1)}
        value={value.join("\n")}
        onChange={(event) => onChange(event.target.value.split("\n"))}
      />
    </Field>
  );
}

function DetailsField({
  legend,
  hint,
  value,
  onChange,
  children,
}: {
  legend: string;
  hint?: string;
  value: Detail[];
  onChange: (value: Detail[]) => void;
  /** Shown above the details that can be typed over. */
  children?: ReactNode;
}) {
  const set = (changed: number, changes: Partial<Detail>) =>
    onChange(value.map((pair, index) => (index === changed ? { ...pair, ...changes } : pair)));
  return (
    <Group legend={legend} hint={hint}>
      {children}
      {value.map((pair, index) => (
        <div
          key={index}
          className="grid grid-cols-[minmax(0,1fr)_44px] gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,3fr)_44px]"
        >
          <Input
            aria-label={`${legend} ${index + 1}: name`}
            value={pair.label}
            onChange={(event) => set(index, { label: event.target.value })}
          />
          <Input
            aria-label={`${legend} ${index + 1}: value`}
            className="col-start-1 sm:col-start-auto"
            value={pair.value}
            onChange={(event) => set(index, { value: event.target.value })}
          />
          <Button
            variant="ghost"
            aria-label={`Remove ${pair.label || "this detail"}`}
            className="col-start-2 row-start-1 min-h-11 sm:col-start-auto"
            onClick={() => onChange(value.filter((_, at) => at !== index))}
          >
            <TrashIcon size={16} />
          </Button>
        </div>
      ))}
      <AddButton onClick={() => onChange([...value, { label: "", value: "" }])}>
        Add a detail
      </AddButton>
    </Group>
  );
}
