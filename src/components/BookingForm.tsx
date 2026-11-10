"use client";

import type { FormEvent } from "react";
import { useState } from "react";
import Link from "next/link";
import Button from "@/components/Button";
import { formatMoney } from "@/lib/utils";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/contexts/AuthContext";
import { payForBooking } from "@/lib/razorpay";

const tipOptions = [0, 500, 1000, 2000];

export default function BookingForm({
  listingId,
  priceCents,
  currency
}: {
  listingId: string;
  priceCents: number;
  currency: string;
}) {
  const [status, setStatus] = useState<string | null>(null);
  const [tipCents, setTipCents] = useState(0);
  const [bookingId, setBookingId] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const { user, isAuthenticated } = useAuth();

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus(null);

    if (!isAuthenticated) {
      setStatus("Please log in as a customer to book this service.");
      return;
    }

    if (user?.role !== "CUSTOMER") {
      setStatus("Only customers can request bookings. Switch to a customer account.");
      return;
    }

    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());

    setIsSubmitting(true);
    try {
      const res = await apiFetch("/api/bookings", {
        method: "POST",
        body: JSON.stringify({ ...payload, listingId, tipCents })
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? "Booking failed. Please try again.");
      }

      setBookingId(data.bookingId);
      const paid = await payForBooking(data.bookingId);
      if (paid) {
        window.location.href = `/bookings/${data.bookingId}`;
        return;
      }

      setStatus("Your booking was saved, but payment was not completed. You can finish payment from your booking.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Could not complete booking payment.");
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <form className="form-grid" onSubmit={onSubmit}>
      <label className="field">
        <span>Start</span>
        <input name="startAt" type="datetime-local" required />
      </label>
      <label className="field">
        <span>End</span>
        <input name="endAt" type="datetime-local" required />
      </label>
      <label className="field">
        <span>Notes</span>
        <textarea name="notes" rows={3} />
      </label>
      <label className="field">
        <span>Add a tip</span>
        <select
          name="tipCents"
          value={tipCents}
          onChange={(event) => setTipCents(Number(event.target.value))}
        >
          {tipOptions.map((value) => (
            <option key={value} value={value}>
              {value === 0 ? "No tip" : formatMoney(value, currency)}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">Pay securely with card, UPI, or netbanking in Razorpay Checkout.</p>
      <div className="card" style={{ background: "#f9fbfd" }}>
        <p className="muted">Estimated total</p>
        <h3>{formatMoney(priceCents + tipCents, currency)}</h3>
      </div>
      {status ? <p className="muted">{status}</p> : null}
      {!isAuthenticated ? (
        <a className="button ghost" href="/login">
          Log in to book
        </a>
      ) : null}
      {bookingId ? (
        <Link className="button ghost" href={`/bookings/${bookingId}`}>
          View booking and retry payment
        </Link>
      ) : null}
      <Button type="submit" disabled={isSubmitting}>
        {isSubmitting ? "Opening secure checkout..." : "Request booking and pay"}
      </Button>
    </form>
  );
}
