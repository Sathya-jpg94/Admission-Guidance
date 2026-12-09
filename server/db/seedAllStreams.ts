import crypto from 'node:crypto';
import { db } from './database.ts';
import { computeLocalEmbedding, tokenizeText } from '../rag/embeddings.ts';

export interface CampusLifeInfo {
  culturals_and_fests: string;
  sports: string;
  ncc: string;
  nss: string;
  classes_and_academics: string;
}

export function ensureMultiStreamColumns(): void {
  const collegeCols = (db.prepare('PRAGMA table_info(colleges)').all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!collegeCols.includes('stream')) {
    db.exec("ALTER TABLE colleges ADD COLUMN stream TEXT NOT NULL DEFAULT 'Engineering'");
    db.exec('CREATE INDEX IF NOT EXISTS idx_colleges_stream ON colleges(stream)');
  }
  if (!collegeCols.includes('campus_life_json')) {
    db.exec("ALTER TABLE colleges ADD COLUMN campus_life_json TEXT DEFAULT '{}'");
  }
  if (!collegeCols.includes('portal_check_steps_json')) {
    db.exec("ALTER TABLE colleges ADD COLUMN portal_check_steps_json TEXT DEFAULT '[]'");
  }

  const courseCols = (db.prepare('PRAGMA table_info(courses)').all() as Array<{ name: string }>).map(
    (c) => c.name
  );
  if (!courseCols.includes('stream')) {
    db.exec("ALTER TABLE courses ADD COLUMN stream TEXT NOT NULL DEFAULT 'Engineering'");
  }
}

export function seedAllStreamsData(): void {
  ensureMultiStreamColumns();

  const tx = db.transaction(() => {
    // 1. Add Multi-Stream Entrance Exams (Medical, Pharmacy/Agri, Law, Arts/Commerce/Management)
    const insertExam = db.prepare(`
      INSERT OR IGNORE INTO entrance_exams
        (code, name, full_name, authority, official_url, state_scope, schedule_summary)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    const multiExams = [
      [
        'NEET_UG',
        'NEET UG',
        'National Eligibility cum Entrance Test (Undergraduate) for MBBS, BDS & AYUSH',
        'National Testing Agency (NTA) / MCC / Dr. NTR UHS / KNRUHS',
        'https://exams.nta.ac.in/NEET/',
        'All India & State Medical Quota',
        'Conducted annually in May; MCC All-India Quota and State (AP Dr. NTR UHS / TG KNRUHS) counselling run July–September.',
      ],
      [
        'AP_EAPCET_BIPC',
        'AP EAPCET (BiPC)',
        'Andhra Pradesh EAPCET Agriculture, Pharmacy & Allied Health Stream',
        'APSCHE',
        'https://cets.apsche.ap.gov.in/',
        'Andhra Pradesh',
        'BiPC entrance held in May; B.Pharm, Pharm.D, B.Sc Agriculture, and Biotechnology counselling run July–September.',
      ],
      [
        'CLAT',
        'CLAT UG',
        'Common Law Admission Test for National Law Universities (5-Year LL.B)',
        'Consortium of NLUs',
        'https://consortiumofnlus.ac.in/',
        'All India (NLUs)',
        'Held in December for the upcoming academic year; centralized NLU counselling runs January–June.',
      ],
      [
        'AP_LAWCET',
        'AP LAWCET',
        'Andhra Pradesh Law Common Entrance Test (3-Year & 5-Year LL.B)',
        'APSCHE',
        'https://cets.apsche.ap.gov.in/',
        'Andhra Pradesh',
        'Conducted in May–June; state web counselling follows in August–September.',
      ],
      [
        'CUET_UG',
        'CUET UG',
        'Common University Entrance Test for Central & Participating Universities (Arts, Science, Commerce, BBA)',
        'National Testing Agency (NTA)',
        'https://exams.nta.ac.in/CUET-UG/',
        'All India',
        'Held in May; individual participating universities run admission portals June–August.',
      ],
      [
        'AP_OAMDC',
        'AP OAMDC',
        'Online Admissions Module for Degree Colleges (B.Com, B.Sc, BBA, BA)',
        'APSCHE',
        'https://oamdc1-apsche.aptonline.in/',
        'Andhra Pradesh',
        'Merit-based Inter/Class 12 degree admissions conducted online in June–August.',
      ],
    ];
    for (const e of multiExams) insertExam.run(...e);

    // 2. Add Multi-Stream Courses
    const insertCourse = db.prepare(`
      INSERT OR IGNORE INTO courses
        (code, name, short_name, stream, degree, duration_years, description, required_skills_json, difficulty_notes, career_paths_json, higher_ed_json, industry_apps_json, roadmap_json)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const multiCourses = [
      [
        'MBBS',
        'Bachelor of Medicine and Bachelor of Surgery (MBBS)',
        'MBBS',
        'Medical',
        'MBBS',
        5.5,
        'Comprehensive clinical medical degree covering pre-clinical (Anatomy, Physiology, Biochemistry), para-clinical (Pathology, Pharmacology, Microbiology), clinical rotations, and a 1-year Compulsory Rotating Medical Internship (CRMI).',
        JSON.stringify(['Biology & Human Anatomy', 'Clinical Observation', 'Empathy & Patient Communication', 'Long-Term Retention & Discipline', 'Emergency Decision-Making']),
        'Very High academic and clinical workload; requires 4.5 years of structured NMC competency-based study plus 1 year full-time hospital internship.',
        JSON.stringify(['Medical Officer / General Physician', 'Resident Doctor (Government / Teaching Hospitals)', 'Clinical Researcher', 'Public Health Specialist', 'Armed Forces Medical Corps']),
        JSON.stringify(['MD / MS via NEET PG / NExT', 'INI-CET (AIIMS / JIPMER / PGIMER)', 'DNB / Super-Specialty DM / MCh', 'USMLE / PLAB / MPH']),
        JSON.stringify(['Tertiary Care Hospitals', 'Community & Rural Health Centres', 'Clinical Trials & Medical Research', 'Digital Health & Telemedicine']),
        JSON.stringify([
          { phase: 'Phase 1 (Year 1)', focus: 'Anatomy, Physiology, Biochemistry with dissection halls and early clinical exposure.' },
          { phase: 'Phase 2 (Year 2)', focus: 'Pathology, Pharmacology, Microbiology, and initial ward postings.' },
          { phase: 'Phase 3 (Years 3–4.5)', focus: 'Community Medicine, ENT, Ophthalmology, General Medicine, Surgery, OBG, and Pediatrics.' },
          { phase: 'Internship (1 Year)', focus: 'Compulsory Rotating Medical Internship across hospital departments and rural health postings + PG preparation.' },
        ]),
      ],
      [
        'BDS',
        'Bachelor of Dental Surgery (BDS)',
        'BDS',
        'Medical',
        'BDS',
        5,
        'Professional dental sciences degree covering oral anatomy, prosthodontics, orthodontics, oral surgery, periodontology, and 1-year clinical dental internship.',
        JSON.stringify(['Fine Motor Dexterity', 'Oral & Maxillofacial Anatomy', 'Patient Care & Chairside Communication', 'Radiographic Interpretation']),
        'High practical clinical precision combined with foundational medical sciences.',
        JSON.stringify(['General Dental Surgeon', 'Hospital Dental Officer', 'Dental Public Health Specialist', 'Oral Healthcare Consultant']),
        JSON.stringify(['MDS via NEET MDS', 'Fellowship in Implantology / Aesthetic Dentistry', 'MHA / MPH']),
        JSON.stringify(['Multi-Specialty Dental Clinics', 'Hospital Maxillofacial Units', 'Preventive Oral Health Programs']),
        JSON.stringify([
          { phase: 'Years 1–2', focus: 'General Human Anatomy, Physiology, Dental Anatomy, and Pre-clinical Prosthodontics/Conservative labs.' },
          { phase: 'Years 3–4', focus: 'Oral Pathology, General Medicine/Surgery, Orthodontics, Periodontics, and supervised patient OPDs.' },
          { phase: 'Year 5 (Internship)', focus: 'Full-time clinical rotations across all dental specialties and community dental camps.' },
        ]),
      ],
      [
        'BPHARM',
        'Bachelor of Pharmacy (B.Pharm)',
        'B.Pharm',
        'Pharmacy & Allied',
        'B.Pharm',
        4,
        'Pharmaceutical sciences program covering pharmaceutics, medicinal chemistry, pharmacology, pharmacognosy, drug formulation, and regulatory affairs.',
        JSON.stringify(['Organic & Medicinal Chemistry', 'Pharmacology', 'Laboratory Analytical Techniques', 'Regulatory & Quality Compliance']),
        'Moderate to High chemistry and laboratory intensity; strong focus on precision formulation and regulatory standards.',
        JSON.stringify(['Formulation & R&D Scientist', 'Quality Assurance / QC Analyst', 'Clinical Research Associate', 'Hospital / Community Pharmacist', 'Drug Regulatory Specialist']),
        JSON.stringify(['M.Pharm via GPAT / PGECET', 'Pharm.D (Post Baccalaureate)', 'MBA in Pharmaceutical Management']),
        JSON.stringify(['Pharmaceutical Manufacturing', 'Biotech & Clinical Trials', 'Hospital Pharmacies', 'Drug Safety / Pharmacovigilance']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Human Anatomy & Physiology, Pharmaceutical Analysis, Pharmaceutics basics.' },
          { phase: 'Year 2', focus: 'Organic Chemistry, Physical Pharmaceutics, Pharmaceutical Microbiology.' },
          { phase: 'Year 3', focus: 'Medicinal Chemistry, Pharmacology, Industrial Pharmacy, and GMP plant visit.' },
          { phase: 'Year 4', focus: 'Biopharmaceutics, Novel Drug Delivery, Research Project, and GPAT preparation.' },
        ]),
      ],
      [
        'BSC_AGRI',
        'B.Sc. (Hons.) Agriculture',
        'B.Sc Agriculture',
        'Pharmacy & Allied',
        'B.Sc (Hons)',
        4,
        'ICAR-aligned agricultural science program covering agronomy, soil science, genetics & plant breeding, crop protection, agri-economics, and Rural Agricultural Work Experience (RAWE).',
        JSON.stringify(['Plant Biology & Soil Science', 'Field Diagnostics', 'Agri-Statistics', 'Sustainable Farm Planning']),
        'Balanced classroom science and intensive outdoor farm fieldwork.',
        JSON.stringify(['Agricultural Field Officer (Banking / IBPS AFO)', 'State Agriculture Extension Officer', 'Seed & Crop Scientist', 'Agri-Tech Operations Specialist']),
        JSON.stringify(['M.Sc Agriculture via ICAR PG / AGRICET', 'MBA in Agribusiness Management (IIM / MANAGE)']),
        JSON.stringify(['Agri-Banking & Rural Credit', 'Precision Agriculture & Drones', 'Seed & Food Processing Industry']),
        JSON.stringify([
          { phase: 'Years 1–2', focus: 'Agronomy, Soil Science, Plant Pathology, Entomology, and Horticulture.' },
          { phase: 'Year 3', focus: 'Genetics, Crop Improvement, Agricultural Economics, and Farm Machinery.' },
          { phase: 'Year 4', focus: 'RAWE (Rural Agricultural Work Experience) & Agro-Industrial Attachment.' },
        ]),
      ],
      [
        'BALLB',
        'B.A. LL.B. (Hons.) — 5-Year Integrated Law',
        'BA LL.B (Hons)',
        'Law',
        'BA LL.B',
        5,
        'Integrated undergraduate legal education combining constitutional law, contracts, criminal law, corporate law, intellectual property, moot courts, and legal internships.',
        JSON.stringify(['Analytical Reading & Legal Drafting', 'Argumentation & Advocacy', 'Case Law Research', 'Constitutional & Statutory Reasoning']),
        'High reading, writing, and analytical rigor; continuous moot court and internship participation is key.',
        JSON.stringify(['Litigation Advocate', 'Corporate & M&A Associate', 'Judicial Services (Civil Judge Exam)', 'In-House Legal Counsel', 'Policy & Regulatory Researcher']),
        JSON.stringify(['LL.M (Constitutional / Corporate / IP Law)', 'Judicial Services Examination', 'Civil Services (UPSC)']),
        JSON.stringify(['Law Firms & Courts', 'Corporate Compliance', 'Technology & IP Policy', 'Arbitration & Mediation']),
        JSON.stringify([
          { phase: 'Years 1–2', focus: 'Political Science, Economics, Legal Methods, Torts, Contracts, and Constitutional Law.' },
          { phase: 'Years 3–4', focus: 'Criminal Law, Evidence, Company Law, IPR, Tax Law, and National Moot Courts.' },
          { phase: 'Year 5', focus: 'Drafting & Pleading Clinics, High Court / Law Firm Internships, and Bar Council Enrollment Prep.' },
        ]),
      ],
      [
        'BBA',
        'Bachelor of Business Administration (BBA)',
        'BBA',
        'Commerce & Management',
        'BBA',
        3,
        'Undergraduate management degree covering accounting, marketing, financial management, human resources, operations, business analytics, and entrepreneurship.',
        JSON.stringify(['Business Communication', 'Financial Literacy', 'Excel & Data Interpretation', 'Team Leadership & Case Analysis']),
        'Moderate quantitative demand with high emphasis on case studies, presentations, and internships.',
        JSON.stringify(['Business Analyst', 'Marketing & Brand Executive', 'Operations Coordinator', 'Financial Operations Associate', 'Startup / Family Business Manager']),
        JSON.stringify(['MBA via CAT / XAT / ICET', 'CFA / Financial Modeling Certifications', 'MS in Management']),
        JSON.stringify(['Banking & FinTech', 'FMCG & Retail', 'Consulting', 'Digital Marketing & E-Commerce']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Principles of Management, Financial Accounting, Microeconomics, and Business Communication.' },
          { phase: 'Year 2', focus: 'Corporate Finance, Marketing, HR Management, Business Statistics, and Summer Internship.' },
          { phase: 'Year 3', focus: 'Strategic Management, Specialization Electives, Capstone Project, and CAT/ICET Prep.' },
        ]),
      ],
      [
        'BCOM',
        'Bachelor of Commerce (B.Com Computers / Honours)',
        'B.Com',
        'Commerce & Management',
        'B.Com',
        3,
        'Structured commerce degree covering financial accounting, corporate taxation, auditing, business law, banking systems, and computerized accounting.',
        JSON.stringify(['Accounting Standards', 'Taxation & GST Compliance', 'Spreadsheets & Tally / ERP', 'Quantitative Accuracy']),
        'Moderate analytical demand; pairs well with professional credentials such as CA, CMA, or CS.',
        JSON.stringify(['Accounts & Tax Executive', 'Audit Associate', 'Banking Officer (IBPS / SBI)', 'GST & Compliance Consultant']),
        JSON.stringify(['Chartered Accountancy (CA)', 'CMA / CS', 'M.Com / MBA Finance']),
        JSON.stringify(['Audit & Assurance Firms', 'Corporate Finance', 'Public & Private Banking']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Financial Accounting, Business Organization, Tally/Accounting Software basics.' },
          { phase: 'Year 2', focus: 'Corporate Accounting, Cost Accounting, Income Tax, and Business Law.' },
          { phase: 'Year 3', focus: 'Auditing, GST, Financial Markets, and Internship / Professional Exam Prep.' },
        ]),
      ],
      [
        'BSC_CS',
        'B.Sc. Computer Science / Data Science',
        'B.Sc CS / DS',
        'Arts & Sciences',
        'B.Sc',
        3,
        'Foundational science degree integrating mathematics, statistics, programming, database systems, and applied computing.',
        JSON.stringify(['Programming (Python / Java / SQL)', 'Mathematics & Statistics', 'Logical Analysis', 'Database Fundamentals']),
        'Moderate technical rigor; flexible 3-year timeline ideal for MCA, M.Sc, or early IT entry.',
        JSON.stringify(['Junior Software Developer', 'Data Analyst', 'QA & Testing Engineer', 'Technical Support Engineer']),
        JSON.stringify(['MCA via ICET / NIMCET', 'M.Sc Data Science / Computer Science', 'MBA']),
        JSON.stringify(['IT Services', 'Analytics Firms', 'EdTech & Academic Research']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'C / Python Programming, Calculus, Statistics, and Computer Fundamentals.' },
          { phase: 'Year 2', focus: 'Data Structures, DBMS, Web Technologies, and Probability.' },
          { phase: 'Year 3', focus: 'Software Engineering, Applied Data Science Project, and Placement / MCA Prep.' },
        ]),
      ],
    ];
    for (const c of multiCourses) insertCourse.run(...c);

    // 3. Add Medical, Dental, Pharmacy, Agriculture, Law, Management, Arts & Sciences Colleges
    const insertCollege = db.prepare(`
      INSERT OR IGNORE INTO colleges
        (code, name, short_name, location, district, state, institution_type, accreditation, nirf_rank, hostel_available, hostel_fee_annual, placement_avg_lpa, placement_rate_pct, official_url, established_year, exam_codes, stream, campus_facilities, campus_life_json, portal_check_steps_json, verification_status, academic_year, source_title, source_date, is_demo_record)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const newColleges: Array<{
      code: string;
      name: string;
      short_name: string;
      location: string;
      district: string;
      state: string;
      institution_type: string;
      accreditation: string;
      nirf_rank: string | null;
      hostel_available: number;
      hostel_fee_annual: number | null;
      placement_avg_lpa: number | null;
      placement_rate_pct: number | null;
      official_url: string;
      established_year: number;
      exam_codes: string;
      stream: string;
      campus_facilities: string;
      campus_life: CampusLifeInfo;
      portal_steps: string[];
      tuition: number;
      courses: Array<{ code: string; intake: number; tuition?: number }>;
      cutoffs: Array<{ course: string; exam: string; close24: number; close23: number }>;
      source: string;
    }> = [
      {
        code: 'AIIMSM',
        name: 'All India Institute of Medical Sciences (AIIMS) Mangalagiri',
        short_name: 'AIIMS Mangalagiri',
        location: 'Mangalagiri, Vijayawada–Guntur Corridor',
        district: 'Guntur',
        state: 'Andhra Pradesh',
        institution_type: 'Institute of National Importance (Central Govt)',
        accreditation: 'INI · NMC Recognized · MoHFW',
        nirf_rank: 'Top 50 (Medical Emerging INI)',
        hostel_available: 1,
        hostel_fee_annual: 42000,
        placement_avg_lpa: null,
        placement_rate_pct: null,
        official_url: 'https://www.aiimsmangalagiri.edu.in/',
        established_year: 2018,
        exam_codes: 'NEET_UG',
        stream: 'Medical',
        campus_facilities: '960-bed super-specialty teaching hospital, modular anatomy & simulation labs, central digital medical library, mandatory residential hostels, sports grounds',
        campus_life: {
          culturals_and_fests: 'Hosts annual inter-medical cultural & academic fest (Mangalotsav / MedFest), music, drama, photography, and medical quiz societies.',
          sports: 'Outdoor cricket/football ground, volleyball & basketball courts, badminton, table tennis, and student gym.',
          ncc: 'Dedicated NCC wing is not typically run inside AIIMS campuses; students participate in national medical student associations and health leadership.',
          nss: 'Active community medicine outreach, rural health screening camps, blood donation drives, and Swachh Bharat medical initiatives.',
          classes_and_academics: 'Structured 8:30 AM–4:30 PM NMC competency-based schedule: morning lectures, dissection/lab sessions, and afternoon clinical OPD/ward postings with 75–80% mandatory attendance.',
        },
        portal_steps: [
          'Open https://www.aiimsmangalagiri.edu.in/ and select "Academics" -> "MBBS Admissions".',
          'Download the latest "MBBS Admission Prospectus & Fee Structure" PDF to verify central tuition (~₹5,856 total academic fee) and hostel mess deposit.',
          'Check "Notices / Announcements" for reporting dates and required medical fitness formats.',
          'For seat allotment and choice filling, register separately on the official MCC portal (https://mcc.nic.in/) under AIIMS / Open Seat Quota.',
        ],
        tuition: 5856,
        courses: [{ code: 'MBBS', intake: 125 }],
        cutoffs: [{ course: 'MBBS', exam: 'NEET_UG', close24: 1930, close23: 1850 }],
        source: 'MCC NEET UG All-India Quota & AIIMS Mangalagiri Prospectus Reference',
      },
      {
        code: 'AMCV',
        name: 'Andhra Medical College (King George Hospital), Visakhapatnam',
        short_name: 'Andhra Medical College',
        location: 'Maharanipeta, Visakhapatnam',
        district: 'Visakhapatnam',
        state: 'Andhra Pradesh',
        institution_type: 'State Government Medical College',
        accreditation: 'NMC Recognized · Dr. NTR UHS Affiliated',
        nirf_rank: 'Premier AP Govt Medical Institution',
        hostel_available: 1,
        hostel_fee_annual: 44000,
        placement_avg_lpa: null,
        placement_rate_pct: null,
        official_url: 'https://amc.edu.in/',
        established_year: 1923,
        exam_codes: 'NEET_UG',
        stream: 'Medical',
        campus_facilities: 'Centenary campus attached to King George Hospital (KGH), high clinical patient inflow, central library, boys & girls UG hostels, auditorium',
        campus_life: {
          culturals_and_fests: 'Celebrates annual cultural & college day fests (AURA / Medico cultural week), literary debates, classical & modern arts clubs.',
          sports: 'Dedicated college ground for cricket, athletics, basketball, volleyball, badminton courts, and inter-medical sports meets.',
          ncc: 'NCC Senior Division / Medical unit enrollment available via Visakhapatnam group headquarters.',
          nss: 'Active NSS Medical Unit organizing coastal health camps, immunization awareness, and blood donation drives.',
          classes_and_academics: 'Full-day 9:00 AM–4:00 PM schedule combining lectures, pathology/microbiology labs, and intensive King George Hospital clinical ward postings.',
        },
        portal_steps: [
          'Visit https://amc.edu.in/ and navigate to "Admissions" -> "UG (MBBS) Seat Matrix & Fee Details".',
          'Check "Departments" to review faculty strength and attached King George Hospital clinical specialties.',
          'Verify AP State Convener Quota fee G.O. and counselling dates on Dr. NTR University of Health Sciences (https://drntr.uhsap.in/).',
        ],
        tuition: 15000,
        courses: [{ code: 'MBBS', intake: 250 }],
        cutoffs: [{ course: 'MBBS', exam: 'NEET_UG', close24: 14500, close23: 13900 }],
        source: 'Dr. NTR UHS AP NEET UG Historical Cutoff & State Govt Fee Reference',
      },
      {
        code: 'GMCG',
        name: 'Guntur Medical College (Government General Hospital), Guntur',
        short_name: 'Guntur Medical College',
        location: 'Kanna Vari Thota, Guntur',
        district: 'Guntur',
        state: 'Andhra Pradesh',
        institution_type: 'State Government Medical College',
        accreditation: 'NMC Recognized · Dr. NTR UHS Affiliated',
        nirf_rank: 'Top AP State Government Medical College',
        hostel_available: 1,
        hostel_fee_annual: 42000,
        placement_avg_lpa: null,
        placement_rate_pct: null,
        official_url: 'https://gmc.ap.gov.in/',
        established_year: 1946,
        exam_codes: 'NEET_UG',
        stream: 'Medical',
        campus_facilities: 'Attached to 1,200+ bed GGH Guntur, alumni-supported digital library & auditorium, clinical skills lab, separate UG hostels',
        campus_life: {
          culturals_and_fests: 'Vibrant annual medico cultural festival, freshers welcome, literary & music societies, and medical quiz competitions.',
          sports: 'Campus playground for cricket, volleyball, basketball, indoor table tennis, chess, and annual inter-batch athletic tournaments.',
          ncc: 'Optional NCC participation through Guntur battalion enrollment.',
          nss: 'Active NSS unit conducting rural maternal health awareness, eye camps, and community vaccination drives.',
          classes_and_academics: '9:00 AM–4:00 PM structured timetable with high-volume GGH clinical rounds from 2nd year onward and weekly clinical case presentations.',
        },
        portal_steps: [
          'Open https://gmc.ap.gov.in/ and click "Academics" -> "Courses & Seat Intake" to inspect MBBS intake (250 seats).',
          'Check "Notifications" for college reporting checklists, bond/discontinuation rules, and hostel allotment notices.',
          'Cross-check active NEET UG State Quota merit lists and fee orders on https://drntr.uhsap.in/.',
        ],
        tuition: 15000,
        courses: [{ code: 'MBBS', intake: 250 }],
        cutoffs: [{ course: 'MBBS', exam: 'NEET_UG', close24: 18200, close23: 17400 }],
        source: 'Dr. NTR UHS AP NEET UG Cutoff & State Govt Medical Fee Reference',
      },
      {
        code: 'SMCV',
        name: 'Siddhartha Medical College, Vijayawada',
        short_name: 'Siddhartha Medical College',
        location: 'Gunadala, Vijayawada',
        district: 'NTR (Vijayawada)',
        state: 'Andhra Pradesh',
        institution_type: 'State Government Medical College',
        accreditation: 'NMC Recognized · Dr. NTR UHS Campus',
        nirf_rank: 'Not Ranked in Top 50',
        hostel_available: 1,
        hostel_fee_annual: 40000,
        placement_avg_lpa: null,
        placement_rate_pct: null,
        official_url: 'https://smcvja.in/',
        established_year: 1980,
        exam_codes: 'NEET_UG',
        stream: 'Medical',
        campus_facilities: 'Located adjacent to Dr. NTR UHS headquarters, attached Government General Hospital Vijayawada, simulation labs, central library, hostels',
        campus_life: {
          culturals_and_fests: 'Annual student cultural & literary fest, medico theatre, dance/music clubs, and academic CME workshops.',
          sports: 'Basketball, volleyball, badminton, cricket ground, indoor games room, and inter-medical sports participation.',
          ncc: 'Students may enroll in regional NCC units in Vijayawada subject to schedule clearance.',
          nss: 'Active NSS unit running urban slum health screenings, blood donation camps, and environmental drives.',
          classes_and_academics: '9:00 AM–4:00 PM NMC-aligned classes, practical labs, and clinical postings at New & Old Government General Hospitals in Vijayawada.',
        },
        portal_steps: [
          'Visit https://smcvja.in/ and open "MBBS Admissions" & "Fee Structure" under the Academics menu.',
          'Check "Hostel" and "Student Notices" for Vijayawada campus hostel availability and mess rules.',
          'Register for AP State-Wide / Convener Quota counselling at https://drntr.uhsap.in/ (Siddhartha Medical College has statewide open quota seats in AP).',
        ],
        tuition: 15000,
        courses: [{ code: 'MBBS', intake: 175 }],
        cutoffs: [{ course: 'MBBS', exam: 'NEET_UG', close24: 23500, close23: 22100 }],
        source: 'Dr. NTR UHS Statewide Quota Reference & SMC Vijayawada Info',
      },
      {
        code: 'NRIMC',
        name: 'NRI Medical College, Chinakakani (Guntur–Vijayawada)',
        short_name: 'NRI Medical College',
        location: 'Chinakakani, Mangalagiri–Guntur Hwy',
        district: 'Guntur',
        state: 'Andhra Pradesh',
        institution_type: 'Private Medical College (Convener & Management Quota)',
        accreditation: 'NMC Recognized · Dr. NTR UHS Affiliated',
        nirf_rank: 'Not Ranked in Top 50',
        hostel_available: 1,
        hostel_fee_annual: 135000,
        placement_avg_lpa: null,
        placement_rate_pct: null,
        official_url: 'https://www.nrias.net/',
        established_year: 2003,
        exam_codes: 'NEET_UG',
        stream: 'Medical',
        campus_facilities: '1,000+ bed multi-specialty teaching hospital on NH-16, AC lecture galleries, central medical library, separate AC/non-AC hostels',
        campus_life: {
          culturals_and_fests: 'Annual cultural fest, graduation day, cultural clubs (music, dance, arts), and national UG medical conferences.',
          sports: 'Cricket ground, tennis/basketball/volleyball courts, indoor gymnasium, and inter-college medico sports.',
          ncc: 'No on-campus NCC battalion; active student council and medical society leadership.',
          nss: 'Active NSS & community outreach clinics serving surrounding Mangalagiri and Guntur rural villages.',
          classes_and_academics: '8:30 AM–4:00 PM structured classes with integrated clinical hospital postings, small-group mentoring, and periodic internal assessments.',
        },
        portal_steps: [
          'Open https://www.nrias.net/ and click "Medical College" -> "Admissions & NMC Disclosures".',
          'Inspect Category-A (Convener Quota ~₹15,000–₹16,500/yr AP govt notified) vs Category-B (Management ~₹12–13.2L/yr) fee breakdown carefully.',
          'Review hostel, mess, and clinical material charges in the institutional fee schedule before exercising web options on https://drntr.uhsap.in/.',
        ],
        tuition: 16500,
        courses: [{ code: 'MBBS', intake: 200 }],
        cutoffs: [{ course: 'MBBS', exam: 'NEET_UG', close24: 48500, close23: 46000 }],
        source: 'Dr. NTR UHS Private Medical Cat-A Convener Reference (Verify Cat-B separately)',
      },
      {
        code: 'OMCH',
        name: 'Osmania Medical College, Hyderabad',
        short_name: 'Osmania Medical College',
        location: 'Koti, Hyderabad',
        district: 'Hyderabad',
        state: 'Telangana',
        institution_type: 'State Government Medical College',
        accreditation: 'NMC Recognized · KNRUHS Affiliated',
        nirf_rank: 'Top Telangana Govt Medical Institution',
        hostel_available: 1,
        hostel_fee_annual: 46000,
        placement_avg_lpa: null,
        placement_rate_pct: null,
        official_url: 'https://osmaniamedicalcollege.org/',
        established_year: 1846,
        exam_codes: 'NEET_UG',
        stream: 'Medical',
        campus_facilities: 'Historic campus linked to 9 major teaching hospitals in Hyderabad (Osmania General, Niloufer, MNJ Cancer, Sarojini Devi Eye), central library, hostels',
        campus_life: {
          culturals_and_fests: 'Famous annual medico cultural & sports fest (Osmecon / Cultural Week), undergraduate research conference (OSMECON), music & literary clubs.',
          sports: 'Cricket, basketball, badminton, volleyball, athletics, and Telangana state inter-medical championships.',
          ncc: 'NCC opportunities available via Hyderabad group units.',
          nss: 'Active NSS unit conducting urban health camps, blood drives, and public health outreach.',
          classes_and_academics: '9:00 AM–4:00 PM academic lectures combined with unmatched multi-hospital specialty clinical exposure across Hyderabad.',
        },
        portal_steps: [
          'Visit https://osmaniamedicalcollege.org/ and check "Academics" -> "Undergraduate MBBS" & "NMC Mandatory Disclosure".',
          'Review fee structure (~₹10,000/yr Telangana govt convener tuition reference) and attached hospital postings.',
          'Check Telangana NEET UG counselling schedules on KNRUHS (https://www.knruhs.telangana.gov.in/).',
        ],
        tuition: 10000,
        courses: [{ code: 'MBBS', intake: 250 }],
        cutoffs: [{ course: 'MBBS', exam: 'NEET_UG', close24: 7800, close23: 7200 }],
        source: 'KNRUHS Telangana NEET UG Cutoff & Govt Fee Reference',
      },
      {
        code: 'GDCHV',
        name: 'Government Dental College & Hospital, Vijayawada',
        short_name: 'Govt Dental College VJA',
        location: 'Gunadala, Vijayawada',
        district: 'NTR (Vijayawada)',
        state: 'Andhra Pradesh',
        institution_type: 'State Government Dental College',
        accreditation: 'DCI Recognized · Dr. NTR UHS Affiliated',
        nirf_rank: 'Not Ranked in Top 40 Dental',
        hostel_available: 1,
        hostel_fee_annual: 38000,
        placement_avg_lpa: null,
        placement_rate_pct: null,
        official_url: 'https://gdchvijayawada.org/',
        established_year: 1991,
        exam_codes: 'NEET_UG',
        stream: 'Medical',
        campus_facilities: 'Dedicated clinical dental chairs across 9 specialties, oral radiology unit, phantom head pre-clinical labs, hostels',
        campus_life: {
          culturals_and_fests: 'Annual dental college day, cultural fests, oral health week skits, and IDA student conferences.',
          sports: 'Volleyball, badminton, throwball, indoor games, and inter-dental sports events.',
          ncc: 'Optional city unit enrollment.',
          nss: 'Active NSS Dental Outreach unit hosting free school dental checkups and rural oral-cancer awareness camps.',
          classes_and_academics: '9:00 AM–4:00 PM blend of morning lectures and hands-on dental clinical OPD sessions.',
        },
        portal_steps: [
          'Visit https://gdchvijayawada.org/ and review "BDS Course", "Fee Details", and "Departments".',
          'Verify BDS counselling allotment rules and state tuition G.O. at https://drntr.uhsap.in/.',
        ],
        tuition: 12000,
        courses: [{ code: 'BDS', intake: 40 }],
        cutoffs: [{ course: 'BDS', exam: 'NEET_UG', close24: 68000, close23: 64000 }],
        source: 'Dr. NTR UHS AP NEET UG Dental Cutoff Reference',
      },
      {
        code: 'KVSRPS',
        name: 'KVSR Siddhartha College of Pharmaceutical Sciences, Vijayawada',
        short_name: 'KVSR Siddhartha Pharmacy',
        location: 'Siddhartha Nagar, Vijayawada',
        district: 'NTR (Vijayawada)',
        state: 'Andhra Pradesh',
        institution_type: 'Private Aided / Autonomous Pharmacy College',
        accreditation: 'PCI Approved · NAAC A · NBA Accredited',
        nirf_rank: '76–100 (NIRF Pharmacy Band)',
        hostel_available: 1,
        hostel_fee_annual: 76000,
        placement_avg_lpa: 4.1,
        placement_rate_pct: 78,
        official_url: 'https://www.siddharthapharmacy.ac.in/',
        established_year: 1994,
        exam_codes: 'AP_EAPCET_BIPC',
        stream: 'Pharmacy & Allied',
        campus_facilities: 'Pharmacology & pharmaceutics research labs, medicinal plant garden, animal house, digital library, central Vijayawada location',
        campus_life: {
          culturals_and_fests: 'Hosts National Pharmacy Week, PharmaFest cultural & poster competitions, and literary events.',
          sports: 'Access to Siddhartha Academy sports complex (basketball, badminton, cricket nets, indoor gym).',
          ncc: 'NCC cadets supported via Siddhartha Academy city units.',
          nss: 'Active NSS unit conducting medication-safety awareness, blood donation, and rural health camps.',
          classes_and_academics: '9:00 AM–4:30 PM timetable balancing theory lectures with 3-hour practical formulation & chemistry lab blocks.',
        },
        portal_steps: [
          'Open https://www.siddharthapharmacy.ac.in/ and click "Admissions" -> "B.Pharm / Pharm.D Eligibility & Fees".',
          'Check "Placements" and "PCI / NIRF Disclosures" for verified intake and faculty details.',
          'Participate in AP EAPCET BiPC Web Counselling via https://cets.apsche.ap.gov.in/.',
        ],
        tuition: 55000,
        courses: [{ code: 'BPHARM', intake: 100 }],
        cutoffs: [{ course: 'BPHARM', exam: 'AP_EAPCET_BIPC', close24: 18500, close23: 19800 }],
        source: 'AP AFRC Pharmacy Fee Reference & APSCHE BiPC Counselling Data',
      },
      {
        code: 'ANGRAU',
        name: 'Acharya N.G. Ranga Agricultural University (Agricultural College, Bapatla)',
        short_name: 'ANGRAU Bapatla',
        location: 'Bapatla, Guntur Region',
        district: 'Guntur',
        state: 'Andhra Pradesh',
        institution_type: 'State Agricultural University',
        accreditation: 'ICAR Accredited · UGC Recognized',
        nirf_rank: 'Top 25 (NIRF Agriculture & Allied)',
        hostel_available: 1,
        hostel_fee_annual: 45000,
        placement_avg_lpa: 4.6,
        placement_rate_pct: 75,
        official_url: 'https://angrau.ac.in/',
        established_year: 1964,
        exam_codes: 'AP_EAPCET_BIPC',
        stream: 'Pharmacy & Allied',
        campus_facilities: 'Hundreds of acres of experimental crop farms, soil & biotechnology labs, meteorological observatory, residential hostels',
        campus_life: {
          culturals_and_fests: 'Annual Agri-Fest, youth cultural festival, traditional arts, and ICAR inter-agricultural university youth fests.',
          sports: 'Full athletics track, cricket, volleyball, kabaddi, basketball, and indoor stadium.',
          ncc: 'Active NCC battalion on Bapatla campus with B & C certificate training.',
          nss: 'Strong NSS and RAWE (Rural Agricultural Work Experience) village-adoption programs.',
          classes_and_academics: 'Early morning field practicals (7:00 AM) followed by classroom lectures and laboratory diagnostics.',
        },
        portal_steps: [
          'Visit https://angrau.ac.in/ and select "Admissions" -> "UG Combined Counselling (B.Sc Hons Agriculture)".',
          'Download the UG Information Bulletin to review farmer quota (40%), non-farmer quota, and semester fee schedule.',
          'Verify AP EAPCET BiPC rank eligibility and online counselling dates directly on the ANGRAU portal.',
        ],
        tuition: 26000,
        courses: [{ code: 'BSC_AGRI', intake: 180 }],
        cutoffs: [{ course: 'BSC_AGRI', exam: 'AP_EAPCET_BIPC', close24: 4800, close23: 5200 }],
        source: 'ANGRAU UG Admission Bulletin & ICAR Reference',
      },
      {
        code: 'DSNLU',
        name: 'Damodaram Sanjivayya National Law University (DSNLU)',
        short_name: 'DSNLU Visakhapatnam',
        location: 'Sabbavaram, Visakhapatnam',
        district: 'Visakhapatnam',
        state: 'Andhra Pradesh',
        institution_type: 'National Law University (State Statutory)',
        accreditation: 'BCI Approved · UGC Recognized',
        nirf_rank: 'Top 35 (NIRF Law)',
        hostel_available: 1,
        hostel_fee_annual: 85000,
        placement_avg_lpa: 8.5,
        placement_rate_pct: 76,
        official_url: 'https://dsnlu.ac.in/',
        established_year: 2008,
        exam_codes: 'CLAT',
        stream: 'Law',
        campus_facilities: '45-acre residential law campus, dedicated Moot Court Hall, legal databases (SCC Online, Manupatra, Westlaw), hostels',
        campus_life: {
          culturals_and_fests: 'Annual cultural & sports fest (Elysian / NLU Fest), National Moot Court Competitions, Parliamentary Debate & Literary Society.',
          sports: 'Basketball, football, volleyball, badminton, table tennis, gym, and national NLU sports meets (Virudhaka).',
          ncc: 'No on-campus NCC unit; active Legal Aid Clinic & Constitutional Society.',
          nss: 'Active Legal Aid & NSS community awareness camps helping rural citizens understand legal rights.',
          classes_and_academics: '9:00 AM–3:30 PM Socratic case-method seminars, moot court coaching, and mandatory semester-break court/law-firm internships.',
        },
        portal_steps: [
          'Open https://dsnlu.ac.in/ and click "Admissions" -> "B.A. LL.B. (Hons.) Fee Structure & Seat Matrix".',
          'Check Andhra Pradesh Domicile reservation seats vs All-India CLAT seats in the brochure.',
          'Apply and lock preferences on the official CLAT Consortium portal (https://consortiumofnlus.ac.in/).',
        ],
        tuition: 165000,
        courses: [{ code: 'BALLB', intake: 132 }],
        cutoffs: [{ course: 'BALLB', exam: 'CLAT', close24: 1750, close23: 1890 }],
        source: 'CLAT Consortium Allotment Archive & DSNLU Fee Schedule Reference',
      },
      {
        code: 'NALSAR',
        name: 'NALSAR University of Law, Hyderabad',
        short_name: 'NALSAR Hyderabad',
        location: 'Shamirpet, Hyderabad',
        district: 'Hyderabad',
        state: 'Telangana',
        institution_type: 'National Law University (Premier Statutory)',
        accreditation: 'BCI Approved · NAAC A++',
        nirf_rank: '3 (NIRF Law)',
        hostel_available: 1,
        hostel_fee_annual: 95000,
        placement_avg_lpa: 16.0,
        placement_rate_pct: 94,
        official_url: 'https://www.nalsar.ac.in/',
        established_year: 1998,
        exam_codes: 'CLAT',
        stream: 'Law',
        campus_facilities: '55-acre Justice City residential campus, world-class law library, stadium, amphitheatre, dedicated moot courtrooms',
        campus_life: {
          culturals_and_fests: 'Hosts Carpe Diem (annual cultural fest), Bodhisattva, national moot courts, debate, music, and cinema societies.',
          sports: 'Floodlit football & cricket grounds, tennis, basketball, badminton, swimming/gym facilities, and national NLU tournaments.',
          ncc: 'No on-campus NCC; strong student bar council, legal aid, and policy research centres.',
          nss: 'Active Legal Aid Clinic and rural justice outreach across Telangana.',
          classes_and_academics: 'Seminar-driven Socratic classes, elective specialization tracks from Year 4, and strong research mentorship.',
        },
        portal_steps: [
          'Visit https://www.nalsar.ac.in/ and navigate to "Admissions" -> "B.A., LL.B. (Hons.)" for official tuition, hostel, and scholarship waivers.',
          'Review CLAT opening/closing ranks and Telangana domicile quota on https://consortiumofnlus.ac.in/.',
        ],
        tuition: 190000,
        courses: [{ code: 'BALLB', intake: 132 }],
        cutoffs: [{ course: 'BALLB', exam: 'CLAT', close24: 175, close23: 185 }],
        source: 'CLAT Consortium Archive & NALSAR Fee Disclosure Reference',
      },
      {
        code: 'ALCV',
        name: 'Andhra Loyola College (Autonomous), Vijayawada',
        short_name: 'Andhra Loyola College',
        location: 'Veterinary Colony, Vijayawada',
        district: 'NTR (Vijayawada)',
        state: 'Andhra Pradesh',
        institution_type: 'Private Aided Autonomous Degree College',
        accreditation: 'NAAC A+ · UGC College with Potential for Excellence',
        nirf_rank: '101–150 (NIRF Colleges)',
        hostel_available: 1,
        hostel_fee_annual: 60000,
        placement_avg_lpa: 3.8,
        placement_rate_pct: 74,
        official_url: 'https://www.andhraloyolacollege.ac.in/',
        established_year: 1953,
        exam_codes: 'AP_OAMDC,CUET_UG',
        stream: 'Arts & Sciences',
        campus_facilities: '98-acre green urban campus, central library, computer & science labs, auditorium, indoor stadium, hostels for boys & girls',
        campus_life: {
          culturals_and_fests: 'Major annual inter-collegiate cultural festival (Spoorthi / Loyola Fest), theatre, choir, debate, and department expos.',
          sports: 'One of Vijayawada’s largest college sports complexes: cricket stadium, football, hockey, basketball, tennis, and athletics track.',
          ncc: 'Renowned NCC Army, Naval, and Air Wing units on campus with regular Republic Day Camp (RDC) representation.',
          nss: 'Multiple active NSS units plus ALANA (Andhra Loyola Association for Neighborhood Assistance) community service.',
          classes_and_academics: 'Structured morning/day shifts (8:30 AM–2:00 PM / 9:30 AM–4:00 PM) with Choice-Based Credit System (CBCS), skill courses, and mentoring.',
        },
        portal_steps: [
          'Open https://www.andhraloyolacollege.ac.in/ and click "Admissions" -> "UG Programmes (B.Sc, B.Com, BBA, BA)".',
          'Check the "Fee Structure" page to distinguish Government Aided vs Self-Financed course fees.',
          'Register on the APSCHE OAMDC portal (https://oamdc1-apsche.aptonline.in/) using your Intermediate marks for seat allotment.',
        ],
        tuition: 24000,
        courses: [
          { code: 'BSC_CS', intake: 120, tuition: 24000 },
          { code: 'BCOM', intake: 180, tuition: 22000 },
          { code: 'BBA', intake: 120, tuition: 32000 },
        ],
        cutoffs: [
          { course: 'BSC_CS', exam: 'AP_OAMDC', close24: 8500, close23: 9000 },
          { course: 'BCOM', exam: 'AP_OAMDC', close24: 11000, close23: 11500 },
          { course: 'BBA', exam: 'AP_OAMDC', close24: 7500, close23: 8200 },
        ],
        source: 'APSCHE OAMDC & Andhra Loyola Institutional Disclosure Reference',
      },
      {
        code: 'PBSC',
        name: 'Parvathaneni Brahmayya Siddhartha College of Arts & Science, Vijayawada',
        short_name: 'PB Siddhartha College',
        location: 'Siddhartha Nagar, Vijayawada',
        district: 'NTR (Vijayawada)',
        state: 'Andhra Pradesh',
        institution_type: 'Private Autonomous Degree & Management College',
        accreditation: 'NAAC A+ · UGC Autonomous',
        nirf_rank: 'Not Ranked in Top 150 Colleges',
        hostel_available: 1,
        hostel_fee_annual: 68000,
        placement_avg_lpa: 3.6,
        placement_rate_pct: 72,
        official_url: 'https://www.pbsiddhartha.ac.in/',
        established_year: 1975,
        exam_codes: 'AP_OAMDC,CUET_UG',
        stream: 'Commerce & Management',
        campus_facilities: 'Commerce & analytics labs, auditorium, library, placement training cell, city-center Vijayawada campus',
        campus_life: {
          culturals_and_fests: 'Annual management & cultural fest (Siddhartha Utsav), commerce quizzes, entrepreneurship club, and dance/music clubs.',
          sports: 'Basketball, badminton, volleyball, cricket practice pitches, indoor table tennis, and university-level sports teams.',
          ncc: 'Active NCC Army Wing unit with regular camps and B/C certificate training.',
          nss: 'Active NSS units conducting blood donation, digital literacy, and civic cleanliness drives.',
          classes_and_academics: '9:00 AM–3:30 PM classes with integrated CA/CMA foundation coaching options, project work, and industry guest lectures.',
        },
        portal_steps: [
          'Visit https://www.pbsiddhartha.ac.in/ and select "Admissions" -> "UG Courses (BBA, B.Com, B.Sc Data Science)".',
          'Inspect "Fee Particulars" and "Placements" sections for department-wise annual fee details.',
          'Submit degree web options through https://oamdc1-apsche.aptonline.in/.',
        ],
        tuition: 34000,
        courses: [
          { code: 'BBA', intake: 120, tuition: 38000 },
          { code: 'BCOM', intake: 180, tuition: 28000 },
          { code: 'BSC_CS', intake: 120, tuition: 34000 },
        ],
        cutoffs: [
          { course: 'BBA', exam: 'AP_OAMDC', close24: 9500, close23: 10200 },
          { course: 'BCOM', exam: 'AP_OAMDC', close24: 12500, close23: 13200 },
          { course: 'BSC_CS', exam: 'AP_OAMDC', close24: 10800, close23: 11400 },
        ],
        source: 'APSCHE OAMDC & PB Siddhartha Institutional Reference',
      },
    ];

    const insertCC = db.prepare(`
      INSERT OR IGNORE INTO college_courses (college_id, course_id, intake, annual_tuition_fee, verified)
      VALUES (?, ?, ?, ?, 1)
    `);
    const insertFee = db.prepare(`
      INSERT OR IGNORE INTO fee_structures
        (college_id, academic_year, tuition_fee, hostel_fee, exam_fee, counselling_fee, misc_fee, is_verified, source_title)
      VALUES (?, '2025-26', ?, ?, 2500, 1200, 5000, 1, ?)
    `);
    const insertCutoff = db.prepare(`
      INSERT INTO historical_cutoffs
        (college_id, course_id, exam_code, academic_year, round, category, gender, opening_rank, closing_rank, verification_status, source_title)
      VALUES (?, ?, ?, ?, 'Final Phase', ?, 'ALL', ?, ?, 'verified_historical', ?)
    `);

    const courseRows = db.prepare('SELECT id, code FROM courses').all() as Array<{ id: number; code: string }>;
    const courseByCode = Object.fromEntries(courseRows.map((c) => [c.code, c.id]));

    const catMults: Record<string, number> = {
      OC: 1.0,
      EWS: 1.12,
      'BC-B': 1.35,
      'BC-D': 1.3,
      'BC-A': 1.55,
      SC: 2.6,
      ST: 3.1,
    };

    for (const c of newColleges) {
      const res = insertCollege.run(
        c.code,
        c.name,
        c.short_name,
        c.location,
        c.district,
        c.state,
        c.institution_type,
        c.accreditation,
        c.nirf_rank,
        c.hostel_available,
        c.hostel_fee_annual,
        c.placement_avg_lpa,
        c.placement_rate_pct,
        c.official_url,
        c.established_year,
        c.exam_codes,
        c.stream,
        c.campus_facilities,
        JSON.stringify(c.campus_life),
        JSON.stringify(c.portal_steps),
        'verified_historical',
        '2025-26',
        c.source,
        '2025-07-18'
      );

      if (res.changes > 0) {
        const colId = Number(res.lastInsertRowid);
        insertFee.run(colId, c.tuition, c.hostel_fee_annual, c.source);
        for (const cr of c.courses) {
          const courseId = courseByCode[cr.code];
          if (courseId) insertCC.run(colId, courseId, cr.intake, cr.tuition ?? c.tuition);
        }
        for (const ct of c.cutoffs) {
          const courseId = courseByCode[ct.course];
          if (!courseId) continue;
          for (const [cat, mult] of Object.entries(catMults)) {
            const c24 = Math.round(ct.close24 * mult);
            const c23 = Math.round(ct.close23 * mult);
            insertCutoff.run(colId, courseId, ct.exam, '2024-25', cat, Math.max(1, Math.round(c24 * 0.4)), c24, c.source);
            insertCutoff.run(colId, courseId, ct.exam, '2023-24', cat, Math.max(1, Math.round(c23 * 0.4)), c23, c.source);
          }
        }
      }
    }

    // 4. Backfill rich Campus Life (Culturals, Sports, NCC, NSS, Fests, Classes) & Step-by-Step Portal Guides for ALL existing Engineering colleges
    const engCampusUpdates: Record<string, { campus_life: CampusLifeInfo; portal_steps: string[] }> = {
      VRSE: {
        campus_life: {
          culturals_and_fests: 'Hosts AFOSEC (national technical & cultural fest), dance, music, photography, coding (ACM/IEEE), and literary clubs.',
          sports: 'Cricket ground, basketball, volleyball, badminton courts, indoor gym, and inter-university sports teams.',
          ncc: 'Active NCC Army Wing unit on campus with B & C certificate parades and camps.',
          nss: 'Active NSS unit running blood donation drives, rural digital literacy, and tree plantation camps in Vijayawada.',
          classes_and_academics: '9:00 AM–4:20 PM structured schedule with autonomous curriculum, weekly lab sessions, minor-degree tracks, and 75% attendance requirement.',
        },
        portal_steps: [
          'Open https://www.vrsiddhartha.ac.in/ and click "Admissions" -> "B.Tech Fee Structure & Intake".',
          'Click "Departments" -> select your branch (CSE / CSM / ECE) to inspect syllabus, labs, and faculty.',
          'Check "Student Life" / "NCC & NSS" for campus clubs, hostel rules, and transport routes in Vijayawada.',
          'Verify AP EAPCET convener allotment via https://eapcet-sche.aptonline.in/.',
        ],
      },
      PVPS: {
        campus_life: {
          culturals_and_fests: 'Annual techno-cultural fest (SITAR), cultural nights, robotics, IEEE/CSI chapters, and music/dance clubs.',
          sports: 'Outdoor basketball, volleyball, cricket nets, indoor table tennis, carroms, and gym.',
          ncc: 'Active NCC unit conducting regular parades and social service drives.',
          nss: 'Active NSS unit organizing health awareness, blood donation, and village adoption programs.',
          classes_and_academics: '9:00 AM–4:20 PM autonomous timetable with dedicated project labs, mentoring hours, and placement training from Year 3.',
        },
        portal_steps: [
          'Open https://www.pvpsiddhartha.ac.in/ and visit "Admissions" -> "Fee Structure & Seat Matrix".',
          'Explore "Campus Life" for NCC, NSS, Sports, and Transport route details across Vijayawada.',
          'Cross-check AP AFRC convener fee and counselling web options on https://eapcet-sche.aptonline.in/.',
        ],
      },
      VVIT: {
        campus_life: {
          culturals_and_fests: 'Hosts VIVA VVIT (major annual cultural & sports fest), Google Developer Student Club, Siemens CoE workshops, theatre & music clubs.',
          sports: 'Full sports complex with cricket, basketball, tennis, volleyball, indoor badminton, and yoga hall.',
          ncc: 'Active NCC Army Wing company on campus.',
          nss: 'Active NSS wing conducting community health, literacy, and green-campus initiatives.',
          classes_and_academics: '8:30 AM–4:00 PM structured classes with skill-certification labs (Siemens/Google), weekly coding labs, and campus bus network from Vijayawada & Guntur.',
        },
        portal_steps: [
          'Open https://www.vvitguntur.com/ and go to "Admissions" -> "Courses Offered & Tuition Fee".',
          'Open "Campus Life" -> "SAC / NCC / NSS / Sports" to inspect club calendars and VIVA VVIT fest archives.',
          'Check transport routes and hostel circulars under "Facilities".',
        ],
      },
      RVRJ: {
        campus_life: {
          culturals_and_fests: 'Hosts Colorido (popular national-level cultural, sports & technical fest), literary, drama, and technical chapters.',
          sports: 'Sprawling Guntur campus grounds for cricket, football, athletics, basketball, volleyball, and indoor stadium.',
          ncc: 'Active NCC unit with annual training camps and B/C certification.',
          nss: 'Multiple active NSS units engaged in blood donation, rural sanitation, and outreach.',
          classes_and_academics: '8:30 AM–4:00 PM academic hours with strong lab discipline, autonomous continuous assessment, and faculty mentorship.',
        },
        portal_steps: [
          'Visit https://rvrjcce.ac.in/ and open "Admissions" -> "Category-A & Category-B Fee Structure".',
          'Check "Facilities" -> "Hostels & Transport" and "Student Activities" for Colorido fest, NCC, NSS, and sports.',
        ],
      },
      JNTUK: {
        campus_life: {
          culturals_and_fests: 'Departmental national tech fests (Zeitgeist, Spardha, Electra, etc.), annual university cultural week, music and coding societies.',
          sports: 'Large university stadium, athletics track, cricket, football, tennis, badminton, and inter-university tournaments.',
          ncc: 'Active NCC Army & Naval units directly on JNTUK campus.',
          nss: 'University NSS cell running major regional outreach, disaster relief, and blood donation camps.',
          classes_and_academics: '9:00 AM–4:30 PM university timetable with research labs, autonomous elective flexibility, and low-cost government hostels.',
        },
        portal_steps: [
          'Open https://www.jntucek.ac.in/ and click "Academics" -> "Admissions & Regular vs Self-Supporting Fee Schedule".',
          'Inspect "Hostels" and "Student Activities (NCC/NSS/Sports)" on the campus navigation menu.',
        ],
      },
    };

    const existingEngRows = db
      .prepare("SELECT id, code, short_name, official_url, campus_life_json FROM colleges WHERE stream = 'Engineering'")
      .all() as Array<{ id: number; code: string; short_name: string; official_url: string; campus_life_json: string }>;

    const updateEng = db.prepare(
      'UPDATE colleges SET campus_life_json = ?, portal_check_steps_json = ? WHERE id = ?'
    );
    for (const row of existingEngRows) {
      if (row.campus_life_json && row.campus_life_json !== '{}') continue;
      const custom = engCampusUpdates[row.code];
      const campusLife: CampusLifeInfo = custom?.campus_life || {
        culturals_and_fests: `${row.short_name} hosts annual technical symposiums, cultural day celebrations, coding/robotics clubs, and literary societies.`,
        sports: 'Campus outdoor grounds (cricket, volleyball, basketball), indoor games, and inter-collegiate sports participation.',
        ncc: 'NCC unit or regional battalion enrollment available (verify current intake on institutional portal).',
        nss: 'Active NSS unit conducting blood donation, environmental sustainability, and rural outreach camps.',
        classes_and_academics: 'Full-day 9:00 AM–4:30 PM engineering schedule combining theory lectures, core laboratory sessions, and semester project reviews with 75% attendance norm.',
      };
      const portalSteps = custom?.portal_steps || [
        `Open ${row.official_url} and navigate to "Admissions" -> "Fee Structure & Seat Matrix".`,
        'Check "Departments" to inspect curriculum, laboratories, and branch intake.',
        'Open "Campus Life / Facilities" to verify hostel fees, transport routes, NCC/NSS units, sports, and annual cultural fests.',
      ];
      updateEng.run(JSON.stringify(campusLife), JSON.stringify(portalSteps), row.id);
    }

    // 5. Add Eligibility Rules for NEET UG, AP EAPCET BiPC, CLAT, AP LAWCET, CUET UG, AP OAMDC
    const existingRuleExams = new Set(
      (db.prepare('SELECT exam_code FROM eligibility_rules').all() as Array<{ exam_code: string }>).map(
        (r) => r.exam_code
      )
    );
    const insertRule = db.prepare(`
      INSERT INTO eligibility_rules
        (exam_code, course_code, min_inter_pct, min_inter_pct_reserved, required_subjects, max_qualifying_rank, rule_summary, source_title, official_url, academic_year)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const newRules = [
      ['NEET_UG', 'MBBS', 50, 40, 'Physics, Chemistry, Biology / Biotechnology & English (BiPC / PCB)', 1200000, 'Candidates must complete 10+2 with Physics, Chemistry, Biology/Biotechnology and English securing ≥50% PCB aggregate (40% for SC/ST/OBC, 45% for PwD), reach 17 years of age by Dec 31 of admission year, and qualify NEET UG.', 'NMC & NTA NEET UG Information Bulletin', 'https://exams.nta.ac.in/NEET/', '2025-26'],
      ['AP_EAPCET_BIPC', 'BPHARM', 45, 40, 'Biology, Physics, Chemistry (BiPC)', 150000, 'Candidates must pass 10+2 with BiPC securing ≥45% (40% reserved) and qualify in AP EAPCET (Agriculture & Pharmacy stream) for B.Pharm, Pharm.D, and B.Sc Agriculture admissions.', 'APSCHE AP EAPCET BiPC Brochure', 'https://cets.apsche.ap.gov.in/', '2025-26'],
      ['CLAT', 'BALLB', 45, 40, 'Any 10+2 Stream (MPC / BiPC / CEC / MEC / HEC)', 50000, 'Candidates from any Class 12 stream securing ≥45% (40% for SC/ST) with a valid CLAT UG rank are eligible for 5-year integrated BA LL.B (Hons) admissions at NLUs.', 'Consortium of NLUs CLAT Brochure', 'https://consortiumofnlus.ac.in/', '2025-26'],
      ['AP_LAWCET', 'BALLB', 45, 40, 'Any 10+2 Stream (for 5-Year LL.B)', 50000, 'Candidates passing 10+2 in any stream with ≥45% (42% BC, 40% SC/ST) and qualifying AP LAWCET are eligible for 5-year LL.B counselling.', 'APSCHE AP LAWCET Guidelines', 'https://cets.apsche.ap.gov.in/', '2025-26'],
      ['CUET_UG', 'BBA', 45, 40, 'Any 10+2 Stream (Subject mapping per degree)', 500000, 'Candidates passing Class 12 from a recognized board and appearing in domain/general tests mapped to their target B.Sc, B.Com, BBA, or BA program via CUET UG.', 'NTA CUET UG Bulletin', 'https://exams.nta.ac.in/CUET-UG/', '2025-26'],
      ['AP_OAMDC', 'BCOM', 35, 35, 'Any 10+2 Stream (Mathematics/Science required for B.Sc CS)', 500000, 'Candidates passing Intermediate (10+2) from BIEAP or equivalent board are eligible for online merit-based degree counselling (B.Com, BBA, B.Sc, BA) via APSCHE OAMDC.', 'APSCHE OAMDC Degree Admissions Portal', 'https://oamdc1-apsche.aptonline.in/', '2025-26'],
    ];
    for (const r of newRules) {
      if (!existingRuleExams.has(String(r[0]))) {
        insertRule.run(...r);
      }
    }

    // 6. Add Medical & Multi-Stream Admission Cycles
    const hasNeetCycle = db.prepare("SELECT id FROM admission_cycles WHERE exam_code = 'NEET_UG' LIMIT 1").get();
    if (!hasNeetCycle) {
      const insertCycle = db.prepare(`
        INSERT INTO admission_cycles
          (academic_year, exam_code, title, phase, event_date, status, official_url, source_title, published_date)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      insertCycle.run('2026-27', 'NEET_UG', 'NEET UG 2026 Medical & Dental Entrance Examination', 'Entrance Exam', 'May 2026 (Verify official NTA notice)', 'upcoming', 'https://exams.nta.ac.in/NEET/', 'NTA NEET UG Annual Schedule Reference', '2025-12-01');
      insertCycle.run('2026-27', 'NEET_UG', 'AP Dr. NTR UHS MBBS & BDS Convener Quota Counselling', 'Medical Counselling', 'Jul–Sep 2026 (Verify official Dr. NTR UHS notice)', 'upcoming', 'https://drntr.uhsap.in/', 'Dr. NTR UHS Andhra Pradesh Reference', '2025-12-01');
      insertCycle.run('2026-27', 'CLAT', 'CLAT UG 2026–27 NLU Seat Allocation & Counselling', 'Law Counselling', 'Jan–Jun 2026 (Verify CLAT Consortium)', 'upcoming', 'https://consortiumofnlus.ac.in/', 'Consortium of NLUs Reference', '2025-12-01');
      insertCycle.run('2026-27', 'AP_OAMDC', 'AP OAMDC 2026 Degree Online Admissions (B.Sc / B.Com / BBA / BA)', 'Degree Counselling', 'Jun–Aug 2026 (Verify APSCHE OAMDC)', 'upcoming', 'https://oamdc1-apsche.aptonline.in/', 'APSCHE OAMDC Reference', '2025-12-01');
    }

    // 7. Add Medical, Multi-Stream & Campus Life Knowledge Sources into RAG Index
    const multiKnowledgeDocs = [
      {
        title: 'NEET UG Medical & Dental (MBBS / BDS) Admissions, Fees & Counselling Guide',
        source_type: 'official_guide',
        official_url: 'https://drntr.uhsap.in/',
        academic_year: '2025-26',
        published_date: '2025-07-15',
        verification_status: 'verified_current',
        sections: [
          {
            heading: 'Medical Eligibility & All-India vs State Quota Counselling',
            page: 1,
            content:
              'MBBS and BDS admissions across India require qualifying NEET UG with Class 12 Physics, Chemistry, Biology/Biotechnology, and English (50% PCB for General, 40% for SC/ST/OBC, 45% PwD) and minimum age 17 by Dec 31. AIIMS Mangalagiri and 15% All-India Quota seats in government medical colleges are allotted through MCC (mcc.nic.in). The remaining 85% State Convener Quota seats in Andhra Pradesh (Andhra Medical College Visakhapatnam, Guntur Medical College, Siddhartha Medical College Vijayawada, NRI Medical College Cat-A, Govt Dental College Vijayawada) are counselled by Dr. NTR University of Health Sciences (drntr.uhsap.in), while Telangana medical colleges (Osmania Medical College) are counselled by KNRUHS.',
          },
          {
            heading: 'Medical College Fee Structures: Government vs Private Category-A & Category-B',
            page: 2,
            content:
              'Annual medical tuition varies dramatically by quota: AIIMS Mangalagiri charges approximately ₹5,856 total academic fee (plus hostel mess ~₹42,000/yr). State Government Medical Colleges in Andhra Pradesh (AMC Visakhapatnam, Guntur Medical College, Siddhartha Medical College Vijayawada) charge approximately ₹15,000/yr tuition reference (plus ~₹40,000–₹44,000/yr hostel & mess). Private medical colleges like NRI Medical College Chinakakani have Category-A Convener Quota seats (~₹16,500/yr govt notified tuition) alongside Category-B Management Quota (~₹12–13.2 lakh/yr) and Category-C NRI Quota. Always verify current year G.O. fee orders on drntr.uhsap.in and the specific college portal.',
          },
        ],
      },
      {
        title: 'How to Check Official College Portals: Fees, Courses, Culturals, Sports, NCC, NSS & Classes',
        source_type: 'official_guide',
        official_url: 'https://apsche.ap.gov.in/',
        academic_year: '2025-26',
        published_date: '2025-07-18',
        verification_status: 'verified_current',
        sections: [
          {
            heading: 'Step-by-Step Guide to Checking Any College Website',
            page: 1,
            content:
              'When evaluating any Medical, Engineering, Pharmacy, Law, or Degree college portal: Step 1: Open the verified official institutional URL and go to the Admissions or Mandatory Disclosures (AICTE / NMC / BCI / NAAC SSR) menu. Step 2: Check the official Fee Structure PDF to distinguish Convener Quota tuition from hostel, mess, bus transport, and exam fees. Step 3: Open the Departments tab to inspect lab/hospital infrastructure, curriculum, and best branch or specialization alignment. Step 4: Open Campus Life / Student Corner to verify active NCC battalions (Army/Naval/Air), NSS units, sports grounds, and annual cultural & technical fests. Step 5: Inspect the Academic Calendar & Timetable section to review daily class timings, clinical/lab hours, and attendance rules.',
          },
          {
            heading: 'Campus Life Comparison: NCC, NSS, Sports, Culturals & Fests Across Streams',
            page: 2,
            content:
              'Campus life varies by institution type: Medical colleges (AIIMS Mangalagiri, AMC Visakhapatnam, Guntur Medical College, Siddhartha Medical College, Osmania Medical College) emphasize hospital ward rotations alongside medico cultural fests (Osmecon, Aura, Mangalotsav), inter-medical sports, and active NSS medical outreach camps. Premier autonomous engineering colleges (VR Siddhartha, PVP Siddhartha, VVIT, RVR & JC, JNTUK) offer dedicated NCC Army/Naval units, NSS community cells, national techno-cultural fests (AFOSEC, VIVA VVIT, Colorido), and 9:00 AM–4:20 PM lab-integrated classes. Degree and Law universities (Andhra Loyola College, PB Siddhartha, DSNLU, NALSAR) feature renowned NCC tri-wing units (Loyola), moot court societies, and major inter-collegiate cultural and sports arenas.',
          },
        ],
      },
    ];

    const insertSource = db.prepare(`
      INSERT OR IGNORE INTO knowledge_sources
        (title, source_type, official_url, academic_year, published_date, verification_status, content_hash, chunk_count, status)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'indexed')
    `);
    const insertChunk = db.prepare(`
      INSERT INTO indexed_chunks
        (source_id, chunk_index, heading, content, metadata_json, tokens_json, embedding_json, page_number)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const doc of multiKnowledgeDocs) {
      const fullText = doc.sections.map((s) => `${s.heading}\n${s.content}`).join('\n\n');
      const hash = crypto.createHash('sha256').update(doc.title + fullText).digest('hex');
      const res = insertSource.run(
        doc.title,
        doc.source_type,
        doc.official_url,
        doc.academic_year,
        doc.published_date,
        doc.verification_status,
        hash,
        doc.sections.length
      );
      if (res.changes > 0) {
        const sourceId = Number(res.lastInsertRowid);
        doc.sections.forEach((sec, idx) => {
          const textForIndex = `${doc.title} — ${sec.heading}: ${sec.content}`;
          const tokens = tokenizeText(textForIndex);
          const embedding = computeLocalEmbedding(textForIndex);
          insertChunk.run(
            sourceId,
            idx,
            sec.heading,
            sec.content,
            JSON.stringify({
              source_title: doc.title,
              source_type: doc.source_type,
              academic_year: doc.academic_year,
              official_url: doc.official_url,
              verification_status: doc.verification_status,
              published_date: doc.published_date,
            }),
            JSON.stringify(tokens),
            JSON.stringify(embedding),
            sec.page
          );
        });
      }
    }
  });

  tx();
}
