import { addDays, invTotal, pad, r2, today } from "./calc";
import { blankDb, type Db, type Invoice, type Order, type OrderStatus, type Staff, type WorkLog } from "./types";

/**
 * Sample data shaped like Mining 360 Services' real work: a mining consultancy in Gandhinagar that
 * prepares mining plans and mine closure plans, environmental clearances, surveys, exploration,
 * lab analysis and GEOVIA Surpac training for mine owners (limestone, granite, bentonite, marble…).
 * Client and people names, GSTINs and phone numbers are made up. Dates are relative to today.
 *
 * `keep` = people to carry over as they are (e.g. the Project Manager who already has a login).
 */
export function loadDemo(keep: Staff[] = []): Db {
  const d = blankDb();
  Object.assign(d.settings, {
    unit: "Nos",
    defaultGst: 18,
    creditDays: 30,
    invPrefix: "M360/26-27/",
    ordPrefix: "WO/26-27/",
  });
  const t0 = today();
  const ago = (n: number) => addDays(t0, -n);
  let seq = 0;
  const id = (p: string) => `${p}${(++seq).toString(36).padStart(4, "0")}`;
  // Small fixed random generator so the sample is the same every time
  let seed = 360;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  const pick = <T,>(a: T[]) => a[Math.floor(rnd() * a.length)];
  const between = (a: number, b: number) => a + Math.round(rnd() * (b - a));

  // ---- Clients: mine owners / lease holders ----
  // [name, contact, phone, gstin, city, credit days, travel cost one way, needs overnight stay]
  const clients: [string, string, string, string, string, number, number, boolean][] = [
    ["Shree Ambika Limestone Mines", "Bharatbhai Vaghasiya", "98250 41873", "24AAKFS3381K1Z6", "Jafrabad, Amreli, Gujarat", 30, 1400, true],
    ["Banas Granite Quarry Works", "Mahendrasinh Rajput", "94262 17045", "24ABCFB7712M1Z2", "Danta, Banaskantha, Gujarat", 30, 600, true],
    ["Kutch Bentonite & Minerals Pvt Ltd", "Hitesh Thacker", "99798 30562", "24AADCK5520F1Z9", "Bhuj, Kutch, Gujarat", 30, 1200, true],
    ["Makrana Marble Udyog", "Salim Qureshi", "94141 88320", "08AAGFM4410P1Z5", "Makrana, Nagaur, Rajasthan", 45, 1600, true],
    ["Dholpur Sandstone Exports", "Rajendra Singh Tomar", "94608 21937", "08AAHFD9031L1Z1", "Dholpur, Rajasthan", 30, 2200, true],
    ["Sabarkantha China Clay Works", "Kalpesh Patel", "98795 64210", "24AAOFS6623Q1Z8", "Himmatnagar, Sabarkantha, Gujarat", 15, 300, false],
    ["Dwarka Bauxite Mining Co.", "Ramesh Gadhvi", "97277 50394", "24AAECD3317R1Z3", "Kalyanpur, Devbhumi Dwarka, Gujarat", 45, 1300, true],
    ["Bundi Silica Sand Mines", "Om Prakash Saini", "94133 70258", "08AAJFB2248H1Z7", "Bundi, Rajasthan", 30, 1500, true],
    ["Panchmahal Black Trap Quarry", "Nilesh Baria", "98240 66713", "24ABAFP8095C1Z4", "Godhra, Panchmahal, Gujarat", 15, 450, false],
    ["Mewar Dolomite & Minerals", "Dilip Sharma", "94140 32867", "08AAFCM6719J1Z0", "Udaipur, Rajasthan", 30, 1100, true],
  ];
  const C = clients.map(([name, contact, phone, gstin, city, creditDays]) => {
    const c = { id: id("c"), name, contact, phone: "+91 " + phone, gstin, city, creditDays, address: city };
    d.clients.push(c);
    return c;
  });

  // ---- Team: consultants, field staff and office ----
  // [name, role, monthly cost to company]
  const team: [string, string, number][] = [
    ["Kiran Parmar", "Senior Mining Engineer", 110000],
    ["Nirav Chaudhary", "Mining Engineer", 60000],
    ["Pooja Rathod", "Geologist", 65000],
    ["Mehul Prajapati", "Environmental Engineer", 58000],
    ["Rajesh Solanki", "Surveyor (DGPS / Drone)", 38000],
    ["Ankita Joshi", "GIS / AutoCAD Draughtsman", 32000],
    ["Vishal Meena", "Mining Engineer (Surpac)", 62000],
    ["Sneha Trivedi", "Lab Chemist", 45000],
    ["Jignesh Desai", "Accounts & Liaison", 30000],
  ];
  const hourly = (m: number) => Math.round(m / (d.settings.workDays * d.settings.workHours));
  const S: Staff[] = team.map(([name, role, monthly], k) => ({
    id: id("s"), name, role, monthly, rate: hourly(monthly), active: true,
    phone: "+91 9" + String(824000000 + k * 7351913).slice(0, 9),
  }));
  const pm: Staff = keep.find((p) => p.access === "manager") ?? { id: id("s"), name: "Ritesh Shah", role: "Project Manager", monthly: 85000, rate: hourly(85000), active: true, phone: "+91 98250 77421" };
  if (!pm.monthly) { pm.monthly = 85000; pm.rate = hourly(85000); }
  if (!pm.role || pm.role === "Project Manager") pm.role = "Project Manager";
  d.staff.push(...S, pm, ...keep.filter((p) => p.id !== pm.id));
  const [KP, NC, PR, MP, RS, AJ, VM, ST, JD] = S.map((_, i) => i);
  const PM = -1; // index for the project manager
  const who = (i: number) => (i === PM ? pm : S[i]);

  // ---- What one kind of job involves, phase by phase ----
  interface Phase { task: string; people: number[]; days: number; hrs: [number, number]; notes: string[]; site?: boolean; gap?: number; cost?: [string, number, string][] }
  const P = (task: string, people: number[], days: number, hrs: [number, number], notes: string[], extra: Partial<Phase> = {}): Phase => ({ task, people, days, hrs, notes, ...extra });
  const kickoff = P("Client meeting", [PM, KP], 1, [2, 3], ["Kick-off meeting, scope and document checklist shared", "Collected lease deed, past mining plan and production returns"]);
  const submit = (what: string) => P("Govt submission & follow-up", [JD, PM], 3, [2, 4], [`${what} submitted online, acknowledgement received`, "Follow-up at office on scrutiny comments", "Replied to scrutiny queries with revised plates"], { gap: 8 });
  const JOBS: Record<string, Phase[]> = {
    miningPlan: [
      kickoff,
      P("Site visit", [KP, PR, RS], 3, [8, 10], ["Lease boundary pillars checked with DGPS", "Pit and bench inspection, photos of working faces", "Checked dump, haul road and green belt"], { site: true }),
      P("DGPS / drone survey", [RS, AJ], 2, [7, 9], ["Drone flight over lease area, 82 GCP-tagged images", "DGPS control points and boundary pillars"], { site: true, cost: [["Drone / DGPS equipment hire", 14000, "Drone + RTK rover, per day"]] }),
      P("Geological mapping", [PR], 3, [6, 8], ["Litho contacts and dip/strike readings logged", "Geological cross-sections drafted", "Updated geological plan and sections"]),
      P("Surpac modelling", [VM, NC], 6, [6, 8], ["Built topo surface from drone DTM", "Block model and reserve estimate by bench", "Five-year production plan and pit stages", "Conceptual ultimate pit and dump design"]),
      P("Drawings & plates", [AJ], 5, [7, 8], ["Surface plan and geological plan plates", "Year-wise development plates", "Progressive closure plan plates", "Final plates checked against lease map"]),
      P("Report preparation", [KP, NC], 6, [5, 8], ["Mining plan text chapters 1–5 drafted", "Reserves, production schedule and machinery chapters", "Environment management and PMCP chapters", "Final draft checked and sent to client for signature"], { cost: [["Printing & binding", 6500, "6 sets of mining plan with plates"]] }),
      P("Review", [PM], 2, [2, 3], ["Internal review of draft mining plan", "Checked against latest MCDR 2017 checklist"]),
      submit("Mining plan"),
    ],
    reviewPlan: [
      kickoff,
      P("Site visit", [NC, RS], 2, [8, 10], ["Checked present workings against approved plan", "DGPS of current pit edge and benches"], { site: true }),
      P("Surpac modelling", [VM], 4, [6, 8], ["Updated topo and pit surface", "Revised reserve and 5-year schedule", "Updated pit stages for review period"]),
      P("Drawings & plates", [AJ], 3, [6, 8], ["Revised surface plan and development plates", "PMCP plates updated"]),
      P("Report preparation", [NC, KP], 4, [5, 7], ["Review of mining plan chapters drafted", "Compliance of earlier conditions written", "Final copy for signature"], { cost: [["Printing & binding", 4200, "4 sets with plates"]] }),
      submit("Review of mining plan"),
    ],
    fmcp: [
      kickoff,
      P("Site visit", [KP, MP, RS], 2, [8, 10], ["Mined-out area, pit slopes and benches inspected", "Water body and reclamation potential checked"], { site: true }),
      P("DGPS / drone survey", [RS], 2, [7, 9], ["Drone survey of mined-out area", "Volume of dumps and backfill estimated"], { site: true, cost: [["Drone / DGPS equipment hire", 14000, "Drone + RTK rover, per day"]] }),
      P("Data analysis", [MP], 3, [5, 7], ["Baseline air, water and soil data compiled", "Reclamation and plantation plan worked out", "Closure cost estimate and financial assurance"]),
      P("Drawings & plates", [AJ], 4, [6, 8], ["Closure plan plates", "Post-closure land-use plan"]),
      P("Report preparation", [KP, MP], 5, [5, 7], ["FMCP chapters drafted", "Safety, security and monitoring chapter", "Final FMCP for signature"], { cost: [["Printing & binding", 5200, "5 sets of FMCP"]] }),
      submit("Final mine closure plan"),
    ],
    ec: [
      kickoff,
      P("Sampling", [MP, ST], 3, [8, 10], ["Ambient air monitoring stations set up (PM10, PM2.5)", "Ground and surface water samples collected", "Soil and noise readings at 8 locations"], { site: true, cost: [["Lab chemicals & consumables", 7800, "Filter papers, bottles, reagents"]] }),
      P("Lab analysis", [ST], 4, [6, 8], ["Water samples: pH, TDS, hardness, heavy metals", "Soil analysis: NPK, texture, metals", "PM10 / PM2.5 filters weighed", "Lab results sheet compiled"]),
      P("Sampling", [MP, ST], 2, [8, 9], ["Second round of baseline monitoring", "Biological survey: flora and fauna list"], { site: true, gap: 20 }),
      P("Data analysis", [MP], 4, [5, 7], ["Baseline data tables and graphs", "Impact prediction and mitigation measures", "Conservation plan for schedule-I species"]),
      P("Report preparation", [MP, KP], 6, [5, 8], ["EIA/EMP report chapters 1–4", "EMP, green belt and CSR budget", "Form-1 and pre-feasibility report", "Final EIA report checked"], { cost: [["Printing & binding", 8800, "EIA report sets for public hearing"]] }),
      P("Client meeting", [PM, MP], 1, [3, 5], ["Public hearing preparation with client", "Presentation for SEIAA/SEAC meeting"]),
      submit("EC application on PARIVESH"),
    ],
    survey: [
      P("DGPS / drone survey", [RS, AJ], 3, [8, 10], ["Base station set, GCPs marked and surveyed", "Drone flights over full lease, 240 images", "Checked boundary pillars against lease map"], { site: true, cost: [["Drone / DGPS equipment hire", 14000, "Drone + RTK rover, per day"]] }),
      P("Data analysis", [VM, RS], 3, [6, 8], ["Ortho-mosaic and DTM processed", "Volume of excavation and dumps computed in Surpac", "Compared with last year's survey"]),
      P("Drawings & plates", [AJ], 3, [6, 8], ["Contour map at 1 m interval", "Volume cross-sections plotted"]),
      P("Report preparation", [RS, VM], 2, [5, 7], ["Survey report with volume tables", "Final report and DWG files sent to client"]),
    ],
    exploration: [
      kickoff,
      P("Geological mapping", [PR, NC], 4, [8, 10], ["Traverse mapping 1:2000 over block", "Outcrops sampled and plotted", "Pitting and trenching locations marked"], { site: true }),
      P("Sampling", [PR], 3, [8, 9], ["Channel samples from 6 trenches", "Pit samples bagged and labelled", "Core logging of 4 boreholes"], { site: true, cost: [["Lab chemicals & consumables", 6200, "Sample bags, reagents"]] }),
      P("Lab analysis", [ST], 5, [6, 8], ["Al2O3, SiO2, Fe2O3, TiO2 by XRF", "LOI and moisture tests", "Duplicate and standard checks", "Assay result sheet compiled"]),
      P("Surpac modelling", [VM, PR], 5, [6, 8], ["Borehole database in Surpac", "Ore body wireframes", "Block model and resource estimate (UNFC G3)"]),
      P("Report preparation", [PR, KP], 4, [5, 7], ["Exploration report chapters", "Resource tables and sections", "Final report to client"]),
    ],
    hydro: [
      kickoff,
      P("Site visit", [MP, PR], 2, [8, 10], ["Well inventory of 14 dug wells in 2 km buffer", "Pump test at core zone borewell"], { site: true }),
      P("Data analysis", [MP], 4, [5, 7], ["Water table contours, pre and post monsoon", "Aquifer parameters from pump test", "Ground water balance and impact assessment"]),
      P("Report preparation", [MP], 3, [5, 7], ["Hydrogeological report for CGWA NOC drafted", "Rain water harvesting design added"]),
      submit("CGWA NOC application"),
    ],
    monitoring: [
      P("Sampling", [MP, ST], 2, [8, 10], ["Monthly monitoring: air at 4 stations", "Water and noise monitoring"], { site: true }),
      P("Lab analysis", [ST], 2, [6, 7], ["Monthly samples analysed", "Monthly monitoring report sent"], { cost: [["Lab chemicals & consumables", 3200, "Monthly reagents and filters"]] }),
    ],
    lab: [
      P("Lab analysis", [ST], 6, [6, 8], ["Received 40 samples, logged and prepared", "Crushing, grinding and sample splitting", "Chemical analysis by XRF and wet method", "Silica, iron and alumina results", "QA checks with standards", "Test certificates issued"], { cost: [["Lab chemicals & consumables", 9500, "Reagents, crucibles, XRF pellets"]] }),
    ],
    risk: [
      kickoff,
      P("Site visit", [KP, NC], 2, [8, 10], ["Hazard identification at benches, haul road and magazine", "Checked emergency equipment and first-aid station"], { site: true }),
      P("Report preparation", [KP, NC], 4, [5, 7], ["Risk assessment matrix", "Disaster management plan and emergency contacts", "Safety management plan as per DGMS circular"]),
    ],
    design: [
      kickoff,
      P("Surpac modelling", [VM, NC], 8, [6, 8], ["Topo and drill data imported", "Block model with grade control", "Ultimate pit optimisation", "Bench-wise pit design with ramps", "Dump design and haul road", "Year-wise schedule", "Reserve report by bench", "Design files exported to client"]),
      P("Review", [KP], 2, [3, 4], ["Checked slope angles and ramp gradients", "Reviewed schedule with client team"]),
      P("Report preparation", [NC], 2, [5, 7], ["Design report with plans and sections"]),
    ],
    diligence: [
      kickoff,
      P("Site visit", [KP, PR], 2, [8, 10], ["Lease documents and statutory registers checked", "Pit, reserves and machinery seen on site"], { site: true }),
      P("Data analysis", [KP], 2, [5, 7], ["Reserve and life-of-mine check", "Compliance gaps listed (EC, CTO, CGWA, DGMS)"]),
      P("Report preparation", [KP], 3, [5, 7], ["Due diligence report drafted", "Valuation notes and risks", "Final report to buyer"]),
    ],
    training: [
      P("Training session", [VM], 5, [6, 7], ["Surpac basics: interface, data import", "String files, DTM and solids", "Block model basics", "Pit design exercise", "Assessment and doubt clearing"]),
    ],
    trainingPlan: [
      P("Training session", [KP, VM], 4, [6, 7], ["Mining plan format and MCDR rules", "Reserve estimation and UNFC", "Drawing plates and production schedule", "Mock mining plan review"]),
    ],
  };

  // ---- Orders (work orders) ----
  // [client, service, site, nos, rate, started days ago, job, status, payment habit]
  type Habit = "good" | "slow" | "partial" | "late";
  const orders: [number, string, string, number, number, number, string, OrderStatus, Habit][] = [
    [0, "Review of Mining Plan with PMCP – Limestone", "ML 21/2011, Village Lunsapur", 3, 160000, 235, "reviewPlan", "Completed", "good"],
    [1, "Mining Plan preparation – Granite (lease renewal)", "Q-lease 14/2016, Village Kotda", 3, 150000, 205, "miningPlan", "Completed", "slow"],
    [2, "Final Mine Closure Plan (FMCP) – Bentonite", "ML 7/1998, Village Mamuara", 3, 120000, 190, "fmcp", "Submitted", "good"],
    [3, "Environmental Clearance (EIA/EMP) – Marble", "ML 432/2004, Makrana", 4, 175000, 170, "ec", "In Progress", "partial"],
    [4, "DGPS & drone topographic survey and volume estimation", "Sandstone lease 9/2013, Bari", 2, 72500, 150, "survey", "Completed", "late"],
    [6, "Geological mapping & exploration (G3) – Bauxite", "PL area 3.8 sq km, Kalyanpur", 3, 180000, 140, "exploration", "In Progress", "late"],
    [5, "Hydrogeological study for CGWA NOC", "China clay lease 5/2012, Ilol", 2, 75000, 120, "hydro", "Submitted", "partial"],
    [8, "Periodic environmental monitoring (6 months)", "Black trap quarry, Village Vavdi", 6, 38000, 160, "monitoring", "In Progress", "good"],
    [7, "Lab analysis – silica sand samples", "40 samples, Bundi pits", 40, 1800, 95, "lab", "Completed", "slow"],
    [0, "Open-pit design & reserve estimation in GEOVIA Surpac", "ML 21/2011, Village Lunsapur", 2, 140000, 70, "design", "In Progress", "good"],
    [4, "Due diligence report for mine acquisition", "Sandstone lease 22/2015, Sepau", 1, 95000, 80, "diligence", "Completed", "good"],
    [9, "Risk assessment & Disaster Management Plan", "Dolomite ML 61/2009, Jhamarkotra road", 2, 60000, 40, "risk", "In Progress", "partial"],
    [2, "GEOVIA Surpac Foundation course (3 engineers)", "Training, Gandhinagar office", 3, 35000, 55, "training", "Completed", "good"],
    [3, "Mining Plan preparation course (2 participants)", "Training, Gandhinagar office", 2, 150000, 20, "trainingPlan", "In Progress", "good"],
    [1, "Mining Plan preparation – Granite (new Q-lease)", "Q-lease 3/2026, Village Hadad", 3, 150000, 12, "miningPlan", "In Progress", "good"],
    [9, "PL / ML application – Dolomite block", "Block near Jhamarkotra, 42 ha", 2, 100000, 0, "", "Pending", "good"],
    [7, "DGPS boundary survey – silica sand lease", "Bundi pits", 1, 45000, 0, "", "Cancelled", "good"],
  ];

  const working = (day: string) => new Date(day + "T00:00:00").getDay() !== d.settings.weeklyOff;
  const nextWork = (day: string) => { let x = day; while (!working(x)) x = addDays(x, 1); return x; };
  const created = (day: string) => `${day}T${String(between(12, 14)).padStart(2, "0")}:${String(between(0, 59)).padStart(2, "0")}:00.000Z`; // ~5:30–8:30 pm IST
  const BLOCKERS: Record<string, string[]> = {
    "Site visit": ["Client vehicle not available, visit moved by a day", "Heavy rain at site, inspection half-done"],
    "DGPS / drone survey": ["Wind above 25 km/h, drone flight rescheduled", "Waiting for DGCA flight permission in green zone"],
    "Govt submission & follow-up": ["Portal down, upload pending", "Waiting for client signature on Form-A"],
    "Report preparation": ["Waiting for last 5 years production returns from client"],
    "Lab analysis": ["XRF under calibration, samples on hold"],
    "Surpac modelling": ["Waiting for borehole logs from client"],
  };

  orders.forEach(([c, service, site, qty, rate, startAt, job, status, habit], k) => {
    // Running jobs are part-way through today: about two-thirds of their usual length
    const est = job ? (job === "monitoring" ? 160 : Math.round(JOBS[job].reduce((t, ph) => t + (ph.days * 7) / 6 + (ph.gap ?? 3), 0))) : 0;
    const startAgo = status === "In Progress" && job !== "monitoring" && startAt > est * 0.9 ? Math.round(est * 0.65) : startAt;
    const o: Order = { id: id("o"), no: d.settings.ordPrefix + pad(k + 1), date: ago(Math.max(startAgo, 2) + 3), clientId: C[c].id, material: service, site, qty, rate, status };
    d.orders.push(o);
    if (!job) return;
    const [, , , , , , travel, overnight] = clients[c];
    const phases = job === "monitoring" ? Array.from({ length: 6 }, () => JOBS.monitoring).flat() : JOBS[job];
    const people = new Set<string>();
    const milestones: string[] = []; // day each phase finished
    let day = nextWork(ago(startAgo));
    for (const [pi, ph] of phases.entries()) {
      if (pi) day = nextWork(addDays(day, ph.gap ?? (job === "monitoring" ? (pi % 2 ? 1 : 24) : between(1, 5))));
      if (day > t0) break;
      const first = day;
      let last = day;
      for (let n = 0; n < ph.days && day <= t0; n++) {
        for (const p of ph.people) {
          const s = who(p);
          people.add(s.id);
          const isLast = n === ph.days - 1;
          const blockers = BLOCKERS[ph.task];
          const blocked = !!blockers && rnd() < 0.07;
          const w: WorkLog = {
            id: id("w"), orderId: o.id, staffId: s.id, date: day, rate: s.rate,
            hours: blocked ? between(2, 4) : between(ph.hrs[0], ph.hrs[1]),
            task: ph.task,
            notes: blocked ? pick(blockers) : ph.notes[Math.min(n, ph.notes.length - 1)],
            status: blocked ? "blocked" : isLast || day === t0 ? (day === t0 && !isLast ? "progress" : "done") : "progress",
            by: "team", createdAt: created(day),
          };
          d.workLogs.push(w);
        }
        last = day;
        day = nextWork(addDays(day, 1));
      }
      day = last;
      milestones.push(last);
      // Costs of the phase
      if (ph.site) {
        const nights = overnight ? ph.days : 0;
        for (const p of ph.people) {
          const s = who(p);
          d.expenses.push({ id: id("x"), orderId: o.id, staffId: s.id, date: first, category: "Travel (train / flight / bus)", amount: travel * 2, notes: `Return travel to ${clients[c][4].split(",")[0]}` });
          if (nights) d.expenses.push({ id: id("x"), orderId: o.id, staffId: s.id, date: first, category: "Hotel / Stay", amount: nights * between(16, 24) * 100, notes: `${nights} night${nights > 1 ? "s" : ""}` });
          d.expenses.push({ id: id("x"), orderId: o.id, staffId: s.id, date: first, category: "Food & daily allowance", amount: ph.days * 500, notes: `DA ${ph.days} day${ph.days > 1 ? "s" : ""} × ₹500` });
        }
        d.expenses.push({ id: id("x"), orderId: o.id, date: first, category: "Local conveyance / vehicle hire", amount: ph.days * between(22, 30) * 100, notes: "Hired vehicle at site" });
      }
      for (const [cat, amt, note] of ph.cost ?? []) {
        const n = cat.startsWith("Drone") ? ph.days : 1;
        d.expenses.push({ id: id("x"), orderId: o.id, date: last, category: cat, amount: amt * n, notes: n > 1 ? `${note} × ${n}` : note });
      }
      if (ph.task === "Govt submission & follow-up" && !phases.slice(0, pi).some((x) => x.task === ph.task)) {
        d.expenses.push({ id: id("x"), orderId: o.id, date: first, category: "Govt fees & challans", amount: job === "ec" ? 25000 : job === "hydro" ? 10000 : 5000, notes: "Processing fee paid on behalf of client" });
      }
    }
    o.team = [...people];

    // ---- Billing: stage-wise (advance, draft, final) or per month / per sample ----
    const finished = milestones[milestones.length - 1];
    let stageDays: string[] = [];
    if (job === "monitoring") stageDays = milestones.filter((_, i) => i % 2 === 1); // one bill per monthly report
    else if (job === "lab") stageDays = [finished];
    else if (qty === 1) stageDays = status === "Completed" ? [finished] : [];
    else if (job.startsWith("training")) stageDays = [ago(startAgo + 2)]; // course fee paid up-front
    else {
      const adv = ago(startAgo);
      const mid = milestones[Math.floor(milestones.length * 0.6)] ?? "";
      stageDays = [adv];
      if (mid && mid <= t0 && (status !== "In Progress" || milestones.length > phases.length * 0.6)) stageDays.push(mid);
      if (status === "Completed") stageDays.push(finished);
      if (qty === 4 && stageDays.length >= 2) stageDays.splice(1, 0, milestones[Math.floor(milestones.length * 0.35)]);
      stageDays = stageDays.slice(0, qty);
    }
    const unitsPer = job === "lab" ? qty : job.startsWith("training") ? qty : 1;
    stageDays.forEach((date, si) => {
      if (!date || date > t0) return;
      const label = job === "monitoring" ? `month ${si + 1} of 6` : job === "lab" ? "40 samples" : job.startsWith("training") ? `course fee, ${qty} participants` : qty === 1 ? "full fee" : `stage ${si + 1} of ${qty}${si === 0 ? " (advance)" : si === qty - 1 ? " (on submission)" : ""}`;
      const inv: Invoice = {
        id: id("i"), no: "", date, due: addDays(date, C[c].creditDays ?? 30), clientId: C[c].id, orderId: o.id,
        material: `${service} – ${label}`, vehicle: `Client WO ${100 + k}/${date.slice(2, 4)}`, qty: unitsPer, rate, gst: 18, other: 0,
      };
      d.invoices.push(inv);
      const total = invTotal(inv);
      const base = r2(unitsPer * rate);
      const tds = r2(base * 0.1); // TDS u/s 194J on professional fees
      const age = Math.round((Date.parse(t0) - Date.parse(date)) / 86400000);
      const payDay = (lag: number) => addDays(date, Math.min(age - 1, lag));
      const full = () => {
        const on = payDay(habit === "slow" ? between(40, 60) : between(8, 28));
        d.payments.push({ id: id("p"), invoiceId: inv.id, date: on, amount: r2(total - tds), mode: pick(["NEFT", "RTGS", "NEFT", "IMPS"]), ref: "UTR" + (5100000 + between(10000, 99999)) });
        d.payments.push({ id: id("p"), invoiceId: inv.id, date: on, amount: tds, mode: "Adjustment / TDS", ref: "TDS 194J", notes: "10% TDS on professional fee" });
      };
      if (age < 6) return; // just billed
      if (habit === "good") full();
      else if (habit === "slow") { if (age > 50) full(); }
      else if (habit === "partial") {
        if (si === 0) full();
        else if (age > 20) d.payments.push({ id: id("p"), invoiceId: inv.id, date: payDay(18), amount: Math.round((total * 0.5) / 1000) * 1000, mode: "NEFT", ref: "UTR" + (5200000 + between(10000, 99999)), notes: "Part payment" });
      } else if (habit === "late" && si === 0) full();
    });
  });

  // Invoice numbers in date order
  d.invoices.sort((a, b) => a.date.localeCompare(b.date));
  d.invoices.forEach((inv, i) => (inv.no = d.settings.invPrefix + pad(i + 1)));
  d.settings.nextInv = d.invoices.length + 1;
  d.settings.nextOrd = orders.length + 1;
  return d;
}
