// Ready-made plan sets a new business can start from. Every price and limit can be changed.
import type { PlanUnit } from "./storeTypes";

export type TemplatePlan = { name: string; duration: number; unit: PlanUnit; speed: number; dataGb: number | null; devices: number; price: number };
export type PlanTemplate = { id: string; name: string; forWho: string; plans: TemplatePlan[] };

export const PLAN_TEMPLATES: PlanTemplate[] = [
  { id: "hostel", name: "Student hostel", forWho: "Hostels, lodges and campuses", plans: [
    { name: "1 Hour", duration: 1, unit: "hours", speed: 5, dataGb: null, devices: 1, price: 100 },
    { name: "Daily", duration: 1, unit: "days", speed: 5, dataGb: 2, devices: 1, price: 300 },
    { name: "Weekly", duration: 7, unit: "days", speed: 8, dataGb: 10, devices: 1, price: 1500 },
    { name: "Monthly", duration: 30, unit: "days", speed: 10, dataGb: 40, devices: 1, price: 5000 },
  ] },
  { id: "estate", name: "Estate or home", forWho: "Estates, apartments and family homes", plans: [
    { name: "Weekly", duration: 7, unit: "days", speed: 10, dataGb: null, devices: 1, price: 2500 },
    { name: "Monthly", duration: 30, unit: "days", speed: 10, dataGb: null, devices: 1, price: 8000 },
    { name: "Monthly Family", duration: 30, unit: "days", speed: 20, dataGb: null, devices: 3, price: 15000 },
  ] },
  { id: "cafe", name: "Café, restaurant or shop", forWho: "Short visits while customers eat or shop", plans: [
    { name: "30 Minutes", duration: 30, unit: "minutes", speed: 5, dataGb: 0.5, devices: 1, price: 50 },
    { name: "2 Hours", duration: 2, unit: "hours", speed: 5, dataGb: 1, devices: 1, price: 200 },
    { name: "Day Pass", duration: 1, unit: "days", speed: 5, dataGb: 3, devices: 1, price: 500 },
  ] },
  { id: "office", name: "Office or co-working", forWho: "Workspaces, hubs and offices", plans: [
    { name: "Day Pass", duration: 1, unit: "days", speed: 10, dataGb: null, devices: 1, price: 1000 },
    { name: "Weekly", duration: 7, unit: "days", speed: 10, dataGb: null, devices: 1, price: 5000 },
    { name: "Monthly Desk", duration: 30, unit: "days", speed: 20, dataGb: null, devices: 1, price: 15000 },
  ] },
];
