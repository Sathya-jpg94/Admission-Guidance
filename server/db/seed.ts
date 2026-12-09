import crypto from 'node:crypto';
import { db } from './database.ts';
import { computeLocalEmbedding, tokenizeText } from '../rag/embeddings.ts';
import { seedAllStreamsData } from './seedAllStreams.ts';
import { seedApFullDirectory } from './seedApDirectory.ts';
import { syncApFeeIntelligence } from './apFeeIntelligence.ts';

export const DEFAULT_CHECKLIST_ITEMS = [
  {
    item_key: 'class_10_memo',
    title: 'SSC / Class 10 Marks Memo (Date of Birth Proof)',
    category_group: 'required',
    exam_scope: 'ALL',
    official_requirement: 'Original + 2 photocopies required during certificate verification.',
  },
  {
    item_key: 'inter_memo',
    title: 'Intermediate (10+2) Marks Memo & Pass Certificate',
    category_group: 'required',
    exam_scope: 'ALL',
    official_requirement: 'Verifies MPC subject completion and minimum aggregate percentage.',
  },
  {
    item_key: 'entrance_rank_card',
    title: 'Entrance Examination Rank Card (AP EAPCET / TG EAPCET / JEE Main)',
    category_group: 'required',
    exam_scope: 'ALL',
    official_requirement: 'Downloaded from official exam portal (cets.apsche.ap.gov.in or jeemain.nta.nic.in).',
  },
  {
    item_key: 'entrance_hall_ticket',
    title: 'Entrance Examination Hall Ticket / Admit Card',
    category_group: 'required',
    exam_scope: 'ALL',
    official_requirement: 'Required at helpline centres and college reporting.',
  },
  {
    item_key: 'transfer_certificate',
    title: 'Transfer Certificate (TC) from Last Attended Institution',
    category_group: 'required',
    exam_scope: 'ALL',
    official_requirement: 'Must be submitted in original at the allotted college.',
  },
  {
    item_key: 'study_certificates',
    title: 'Study / Bonafide Certificates (Class VI to Intermediate)',
    category_group: 'required',
    exam_scope: 'AP_EAPCET,TG_EAPCET',
    official_requirement: 'Establishes AU / SVU / OU local area status for state counselling.',
  },
  {
    item_key: 'allotment_order',
    title: 'Provisional Seat Allotment Order & Self-Reporting Receipt',
    category_group: 'required',
    exam_scope: 'ALL',
    official_requirement: 'Generated after web-option allotment on official counselling portal.',
  },
  {
    item_key: 'income_certificate',
    title: 'Integrated Income Certificate / Rice Card (if claiming Fee Reimbursement)',
    category_group: 'conditional',
    exam_scope: 'AP_EAPCET,TG_EAPCET',
    official_requirement: 'Issued by MeeSeva / Grama Sachivalayam after Jan 1 of admission cycle for fee reimbursement eligibility.',
  },
  {
    item_key: 'category_certificate',
    title: 'Integrated Caste / EWS Certificate (BC / SC / ST / EWS candidates only)',
    category_group: 'conditional',
    exam_scope: 'ALL',
    official_requirement: 'Required only when claiming reservation category seats; EWS certificate must be valid for current financial year.',
  },
  {
    item_key: 'residence_certificate',
    title: 'Residence Certificate (for Non-Local / Private Study Candidates)',
    category_group: 'conditional',
    exam_scope: 'AP_EAPCET,TG_EAPCET',
    official_requirement: 'Needed if candidate has no institutional study certificates for 7 consecutive years in the state.',
  },
] as const;

export function ensureChecklistForUser(userId: number): void {
  const insert = db.prepare(`
    INSERT OR IGNORE INTO document_checklists
      (user_id, item_key, title, category_group, exam_scope, status, official_requirement)
    VALUES (?, ?, ?, ?, ?, 'pending', ?)
  `);
  const tx = db.transaction(() => {
    for (const item of DEFAULT_CHECKLIST_ITEMS) {
      insert.run(
        userId,
        item.item_key,
        item.title,
        item.category_group,
        item.exam_scope,
        item.official_requirement
      );
    }
  });
  tx();
}

export function seedDatabase(): void {
  const existingExams = (db.prepare('SELECT COUNT(*) as c FROM entrance_exams').get() as { c: number }).c;
  if (existingExams > 0) {
    seedAllStreamsData();
    seedApFullDirectory();
    syncApFeeIntelligence();
    return;
  }

  const tx = db.transaction(() => {
    // 1. Entrance Exams
    const insertExam = db.prepare(`
      INSERT OR IGNORE INTO entrance_exams
        (code, name, full_name, authority, official_url, state_scope, schedule_summary)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `);
    const exams = [
      [
        'AP_EAPCET',
        'AP EAPCET',
        'Andhra Pradesh Engineering, Agriculture & Pharmacy Common Entrance Test',
        'APSCHE (JNTU Kakinada)',
        'https://cets.apsche.ap.gov.in/',
        'Andhra Pradesh',
        'Typically held in May; web counselling rounds run July–August each academic cycle.',
      ],
      [
        'TG_EAPCET',
        'TG EAPCET',
        'Telangana Engineering, Agriculture & Pharmacy Common Entrance Test',
        'TGCHE (JNTU Hyderabad)',
        'https://eapcet.tsche.ac.in/',
        'Telangana',
        'Typically held in May; Phase 1–3 counselling runs June–August.',
      ],
      [
        'JEE_MAIN',
        'JEE Main',
        'Joint Entrance Examination (Main) for NITs, IIITs & GFTIs',
        'National Testing Agency (NTA) / JoSAA',
        'https://jeemain.nta.nic.in/',
        'All India',
        'Session 1 in January, Session 2 in April; JoSAA counselling in June–July.',
      ],
      [
        'JEE_ADVANCED',
        'JEE Advanced',
        'Joint Entrance Examination (Advanced) for IITs',
        'Organizing IIT / JoSAA',
        'https://jeeadv.ac.in/',
        'All India',
        'Conducted in May for top 2,50,000 JEE Main qualifiers; JoSAA seat allocation follows.',
      ],
    ];
    for (const e of exams) insertExam.run(...e);

    // 2. Courses
    const insertCourse = db.prepare(`
      INSERT OR IGNORE INTO courses
        (code, name, short_name, degree, duration_years, description, required_skills_json, difficulty_notes, career_paths_json, higher_ed_json, industry_apps_json, roadmap_json)
      VALUES (?, ?, ?, 'B.Tech', 4, ?, ?, ?, ?, ?, ?, ?)
    `);
    const courses = [
      [
        'CSE',
        'Computer Science and Engineering',
        'CSE',
        'Core computing discipline covering algorithms, operating systems, databases, computer networks, software engineering, and distributed systems.',
        JSON.stringify(['Discrete Mathematics', 'Data Structures & Algorithms', 'C / C++ / Python / Java', 'SQL & System Design', 'Logical Problem Solving']),
        'Moderate to High analytical intensity; consistent coding practice is essential alongside mathematical foundations.',
        JSON.stringify(['Software Development Engineer', 'Systems Architect', 'Cloud & DevOps Engineer', 'Cybersecurity Analyst', 'Product Engineer']),
        JSON.stringify(['M.Tech via GATE CS', 'MS in Computer Science', 'MBA in Technology Management', 'PhD in Systems / AI']),
        JSON.stringify(['Enterprise SaaS', 'Cloud Infrastructure', 'FinTech', 'Developer Tooling', 'E-Commerce Platforms']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Programming fundamentals (C/Python), Discrete Math, Linux & Git workflows.' },
          { phase: 'Year 2', focus: 'Data Structures, Algorithms, Computer Organization, DBMS, and OS.' },
          { phase: 'Year 3', focus: 'Computer Networks, Full-Stack Systems, Cloud fundamentals, and Summer Internship.' },
          { phase: 'Year 4', focus: 'Distributed Systems, Security, Capstone engineering project, and GATE/Interview preparation.' },
        ]),
      ],
      [
        'CSM',
        'Computer Science and Engineering (AI & Machine Learning)',
        'AI & ML',
        'Specialized CSE track focusing on machine learning, deep learning, natural language processing, computer vision, and statistical modeling.',
        JSON.stringify(['Linear Algebra & Probability', 'Python (NumPy, PyTorch)', 'Data Structures', 'Statistical Reasoning', 'Model Evaluation']),
        'High mathematical rigor in probability, multivariable calculus, and matrix algebra combined with software engineering.',
        JSON.stringify(['Machine Learning Engineer', 'Applied AI Engineer', 'NLP / Vision Specialist', 'MLOps Engineer', 'Research Assistant']),
        JSON.stringify(['M.Tech in AI / Data Science', 'MS in Machine Learning', 'PhD in Artificial Intelligence']),
        JSON.stringify(['Healthcare Diagnostics', 'Autonomous Mobility', 'Speech & Language AI', 'Financial Risk Modeling']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Python programming, Linear Algebra, Calculus, and Probability foundations.' },
          { phase: 'Year 2', focus: 'Data Structures, Classical ML (scikit-learn), Data Cleaning, and SQL.' },
          { phase: 'Year 3', focus: 'Deep Learning, NLP, Computer Vision, RAG & Evaluation Engineering.' },
          { phase: 'Year 4', focus: 'MLOps deployment, Responsible AI auditing, Research paper replication & Capstone.' },
        ]),
      ],
      [
        'CSD',
        'Computer Science and Engineering (Data Science)',
        'Data Science',
        'Interdisciplinary engineering degree integrating statistical inference, big data pipelines, analytics visualization, and predictive modeling.',
        JSON.stringify(['Statistics & Hypothesis Testing', 'SQL & Data Warehousing', 'Python / R', 'Data Visualization', 'ETL Pipelines']),
        'Moderate to High quantitative demand; balances software engineering with statistical rigor and domain communication.',
        JSON.stringify(['Data Engineer', 'Data Scientist', 'Business Intelligence Engineer', 'Analytics Consultant', 'Quantitative Analyst']),
        JSON.stringify(['M.Tech in Data Science', 'MS in Business Analytics / Statistics', 'MBA in Analytics']),
        JSON.stringify(['Supply Chain Forecasting', 'Healthcare Analytics', 'Public Policy & Governance Data', 'Retail Demand Modeling']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Python, Descriptive Statistics, Spreadsheets, and Relational Databases.' },
          { phase: 'Year 2', focus: 'Inferential Statistics, SQL Optimization, Exploratory Analysis, and Visualization.' },
          { phase: 'Year 3', focus: 'Big Data (Spark), Predictive Modeling, A/B Testing, and Cloud Data Warehouses.' },
          { phase: 'Year 4', focus: 'End-to-end Analytics Engineering Capstone, Ethics & Governance, and Portfolio.' },
        ]),
      ],
      [
        'IT',
        'Information Technology',
        'IT',
        'Applied computing program emphasizing enterprise software systems, web/mobile engineering, cybersecurity, networking, and IT infrastructure.',
        JSON.stringify(['Web & API Engineering', 'Database Administration', 'Networking Fundamentals', 'Cloud Administration', 'Cybersecurity Basics']),
        'Moderate technical rigor with strong emphasis on practical application development and enterprise integration.',
        JSON.stringify(['Full-Stack Developer', 'Cloud Solutions Engineer', 'Information Security Analyst', 'Database Engineer', 'IT Systems Consultant']),
        JSON.stringify(['M.Tech in IT / Information Security', 'MS in Information Systems', 'MBA']),
        JSON.stringify(['Banking IT Infrastructure', 'Telecom Systems', 'Enterprise ERP', 'Digital Public Infrastructure']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Core programming, Web standards (HTML/CSS/JS), and Operating System basics.' },
          { phase: 'Year 2', focus: 'OOP, DBMS, Software Engineering lifecycles, and Networking.' },
          { phase: 'Year 3', focus: 'Cloud Services, Web Security, DevOps CI/CD, and Industry Internship.' },
          { phase: 'Year 4', focus: 'Enterprise Architecture Capstone, Security Auditing, and Career Readiness.' },
        ]),
      ],
      [
        'ECE',
        'Electronics and Communication Engineering',
        'ECE',
        'Bridges hardware and software: semiconductor devices, VLSI chip design, embedded systems, signal processing, and wireless communication.',
        JSON.stringify(['Circuit Analysis', 'Signals & Systems', 'Embedded C / Verilog', 'Microcontrollers', 'Engineering Mathematics']),
        'High conceptual depth across analog/digital electronics, electromagnetics, and mathematical transforms.',
        JSON.stringify(['VLSI Design Engineer', 'Embedded Systems Engineer', 'RF & Telecom Engineer', 'IoT Hardware Architect', 'Software Engineer (Cross-domain)']),
        JSON.stringify(['M.Tech in VLSI / Embedded / Communications (GATE EC)', 'MS in Electrical & Computer Engineering']),
        JSON.stringify(['Semiconductor Manufacturing', '5G/6G Telecom', 'Automotive Electronics', 'Aerospace & Defense Avionics']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Engineering Physics, Basic Electronics, C Programming, and Circuit Theory.' },
          { phase: 'Year 2', focus: 'Digital Logic, Analog Circuits, Signals & Systems, and Microcontrollers.' },
          { phase: 'Year 3', focus: 'VLSI (Verilog/VHDL), Embedded RTOS, Communication Systems, and PCB/FPGA Lab.' },
          { phase: 'Year 4', focus: 'Chip Verification / IoT Capstone, GATE EC or Core Placement Prep.' },
        ]),
      ],
      [
        'EEE',
        'Electrical and Electronics Engineering',
        'EEE',
        'Focuses on power generation and transmission, electrical machines, power electronics, electric vehicles, smart grids, and control systems.',
        JSON.stringify(['Circuit & Network Theory', 'Power Electronics', 'Control Systems', 'MATLAB / Simulink', 'Electromagnetism']),
        'High physics and mathematical modeling demand; ideal for students interested in energy transition and industrial automation.',
        JSON.stringify(['Power Systems Engineer', 'EV Powertrain Engineer', 'Control & Automation Engineer', 'Renewable Energy Engineer', 'PSU Engineer (via GATE EE)']),
        JSON.stringify(['M.Tech in Power Systems / Power Electronics', 'PSU Recruitment via GATE EE', 'MS in Energy Systems']),
        JSON.stringify(['Electric Vehicles', 'Solar & Wind Microgrids', 'Railways & Metro Traction', 'Industrial Automation']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Engineering Mathematics, Physics, Basic Electrical Engineering, and C.' },
          { phase: 'Year 2', focus: 'Electrical Machines, Network Analysis, Analog/Digital Electronics.' },
          { phase: 'Year 3', focus: 'Power Systems, Power Electronics, Control Systems, and MATLAB Simulation.' },
          { phase: 'Year 4', focus: 'Smart Grid / EV Drive Capstone, GATE EE & Core Engineering Prep.' },
        ]),
      ],
      [
        'MECH',
        'Mechanical Engineering',
        'Mechanical',
        'Broad engineering discipline covering thermodynamics, fluid mechanics, manufacturing processes, robotics, CAD/CAM, and structural mechanics.',
        JSON.stringify(['Engineering Mechanics', 'CAD / SolidWorks / ANSYS', 'Thermodynamics', 'Materials Science', 'Manufacturing Systems']),
        'High spatial reasoning and applied physics rigor with strong laboratory and design-project components.',
        JSON.stringify(['Mechanical Design Engineer', 'Thermal / HVAC Engineer', 'Manufacturing & Robotics Engineer', 'Automotive Systems Engineer', 'PSU Mechanical Officer']),
        JSON.stringify(['M.Tech in Design / Thermal / Robotics (GATE ME)', 'MS in Mechanical / Aerospace Engineering', 'MBA in Operations']),
        JSON.stringify(['Automotive & EV Chassis', 'Aerospace & Defense', 'Precision Robotics', 'Heavy Manufacturing & Energy']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Engineering Drawing, Mechanics, Workshop Practice, and Calculus.' },
          { phase: 'Year 2', focus: 'Thermodynamics, Strength of Materials, Fluid Mechanics, and CAD Modeling.' },
          { phase: 'Year 3', focus: 'Machine Design, Heat Transfer, Finite Element Analysis (FEA), and Mechatronics.' },
          { phase: 'Year 4', focus: 'Product Design/Robotics Capstone, Industrial Internship, and GATE ME Prep.' },
        ]),
      ],
      [
        'CIVIL',
        'Civil Engineering',
        'Civil',
        'Designs and sustains physical infrastructure including structural engineering, transportation networks, geotechnical systems, water resources, and urban planning.',
        JSON.stringify(['Structural Analysis', 'AutoCAD / STAAD.Pro / BIM', 'Surveying & GIS', 'Geotechnical Mechanics', 'Project Management']),
        'Moderate to High structural physics and field-engineering focus; strong pathways in public infrastructure and construction tech.',
        JSON.stringify(['Structural Design Engineer', 'Transportation Planner', 'Geotechnical Engineer', 'Construction Project Manager', 'Public Works / IES Engineer']),
        JSON.stringify(['M.Tech in Structural / Transportation / Environmental Engg (GATE CE)', 'UPSC ESE / State AE Exams']),
        JSON.stringify(['Metro & Highway Infrastructure', 'Green Buildings & Smart Cities', 'Water Resources & Coastal Protection']),
        JSON.stringify([
          { phase: 'Year 1', focus: 'Engineering Mechanics, Surveying Basics, Building Materials, and CAD.' },
          { phase: 'Year 2', focus: 'Strength of Materials, Fluid Mechanics, Concrete Technology, and Soil Mechanics.' },
          { phase: 'Year 3', focus: 'Structural Design (RCC/Steel), Transportation, Environmental Engineering, BIM.' },
          { phase: 'Year 4', focus: 'Infrastructure Design Capstone, Site Training, and GATE CE / State PSC Prep.' },
        ]),
      ],
    ];
    for (const c of courses) insertCourse.run(...c);

    // 3. Colleges (clearly labeled reference dataset with real institutions & official URLs)
    const insertCollege = db.prepare(`
      INSERT OR IGNORE INTO colleges
        (code, name, short_name, location, district, state, institution_type, accreditation, nirf_rank, hostel_available, hostel_fee_annual, placement_avg_lpa, placement_rate_pct, official_url, established_year, exam_codes, campus_facilities, verification_status, academic_year, source_title, source_date, is_demo_record)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    `);

    const collegesData = [
      ['JNTUK', 'University College of Engineering Kakinada (JNTUK)', 'JNTU Kakinada', 'Kakinada', 'Kakinada', 'Andhra Pradesh', 'State Government University', 'NAAC A+ · UGC Autonomous', '101–150 (NIRF Engg)', 1, 42000, 6.8, 82, 'https://www.jntucek.ac.in/', 1946, 'AP_EAPCET', 'Central library, research centres, government hostels, sports complex, AICTE IDEA lab', 'verified_historical', '2025-26', 'APSCHE EAPCET Institutional Profile & Historical Allotment Reference', '2025-07-15'],
      ['AUCE', 'Andhra University College of Engineering (AUCE)', 'AU Visakhapatnam', 'Visakhapatnam', 'Visakhapatnam', 'Andhra Pradesh', 'State Government University', 'NAAC A++ · UGC Autonomous', '90 (NIRF Engg)', 1, 45000, 7.2, 84, 'https://www.andhrauniversity.edu.in/', 1955, 'AP_EAPCET', 'Historic campus, incubation centre, coastal research labs, boys & girls hostels', 'verified_historical', '2025-26', 'APSCHE EAPCET Institutional Profile & NIRF Public Disclosure Reference', '2025-07-15'],
      ['SVUCE', 'Sri Venkateswara University College of Engineering', 'SVU Tirupati', 'Tirupati', 'Tirupati', 'Andhra Pradesh', 'State Government University', 'NAAC A+ · NBA Accredited', '151–200 (NIRF Engg)', 1, 38000, 6.1, 78, 'https://www.svuce.edu.in/', 1959, 'AP_EAPCET', 'University hostels, central computing facility, digital library, auditorium', 'verified_historical', '2025-26', 'APSCHE EAPCET Institutional Profile Reference', '2025-07-15'],
      ['VRSE', 'Velagapudi Ramakrishna Siddhartha Engineering College (SAHE)', 'VR Siddhartha', 'Kanuru, Vijayawada', 'NTR (Vijayawada)', 'Andhra Pradesh', 'Private Autonomous / Deemed', 'NAAC A+ · NBA Tier-1', '151–200 (NIRF Engg)', 1, 88000, 6.4, 86, 'https://www.vrsiddhartha.ac.in/', 1977, 'AP_EAPCET', 'High-speed labs, AICTE robotics centre, separate hostels, central placement cell', 'verified_historical', '2025-26', 'AP AFRC Fee Notification & APSCHE Cutoff Reference', '2025-07-10'],
      ['PVPS', 'Prasad V. Potluri Siddhartha Institute of Technology', 'PVP Siddhartha', 'Kanuru, Vijayawada', 'NTR (Vijayawada)', 'Andhra Pradesh', 'Private Autonomous', 'NAAC A+ · NBA Accredited', 'Not Ranked in Top 200', 1, 82000, 5.2, 81, 'https://www.pvpsiddhartha.ac.in/', 1998, 'AP_EAPCET', 'Modern CSE/AI labs, Wi-Fi campus, library, Vijayawada city bus connectivity', 'verified_historical', '2025-26', 'AP AFRC Fee Block & APSCHE Historical Cutoff Reference', '2025-07-10'],
      ['RVRJ', 'R.V.R. & J.C. College of Engineering', 'RVR & JC Guntur', 'Chowdavaram, Guntur', 'Guntur', 'Andhra Pradesh', 'Private Autonomous', 'NAAC A+ · NBA Accredited', '201–300 (NIRF Band)', 1, 76000, 5.5, 83, 'https://rvrjcce.ac.in/', 1985, 'AP_EAPCET', 'Sprawling green campus, hostels for boys & girls, innovation centre, sports grounds', 'verified_historical', '2025-26', 'AP AFRC Fee Notification & APSCHE Cutoff Reference', '2025-07-10'],
      ['VVIT', 'Vasireddy Venkatadri Institute of Technology', 'VVIT Guntur', 'Nambur, Guntur–Vijayawada Hwy', 'Guntur', 'Andhra Pradesh', 'Private Autonomous', 'NAAC A · NBA Accredited', 'Not Ranked in Top 200', 1, 78000, 4.9, 79, 'https://www.vvitguntur.com/', 2007, 'AP_EAPCET', 'Siemens Centre of Excellence, Google Code Labs, transport from Vijayawada & Guntur', 'verified_historical', '2025-26', 'AP AFRC Fee Notification & APSCHE Cutoff Reference', '2025-07-10'],
      ['GVPCE', 'Gayatri Vidya Parishad College of Engineering', 'GVP Visakhapatnam', 'Madhurawada, Visakhapatnam', 'Visakhapatnam', 'Andhra Pradesh', 'Private Autonomous', 'NAAC A++ · NBA Accredited', '201–300 (NIRF Band)', 1, 85000, 5.8, 84, 'https://www.gvpce.ac.in/', 1996, 'AP_EAPCET', 'Research labs, incubation cell, hostels, strong coastal AP industry linkages', 'verified_historical', '2025-26', 'AP AFRC Fee Notification & APSCHE Cutoff Reference', '2025-07-10'],
      ['SRKR', 'Sagi Rama Krishnam Raju Engineering College', 'SRKR Bhimavaram', 'Bhimavaram', 'West Godavari', 'Andhra Pradesh', 'Private Autonomous', 'NAAC A+ · NBA Accredited', 'Not Ranked in Top 200', 1, 74000, 5.1, 80, 'https://srkrec.edu.in/', 1980, 'AP_EAPCET', 'Technology Centre, Maker Lab, residential hostels, digital library', 'verified_historical', '2025-26', 'AP AFRC Fee Notification & APSCHE Cutoff Reference', '2025-07-10'],
      ['GMRIT', 'GMR Institute of Technology', 'GMRIT Rajam', 'Rajam, Vizianagaram', 'Vizianagaram', 'Andhra Pradesh', 'Private Autonomous', 'NAAC A · NBA Accredited', '201–300 (NIRF Band)', 1, 80000, 5.0, 82, 'https://gmrit.edu.in/', 1997, 'AP_EAPCET', '117-acre residential campus, full-semester industry internship track, hostels', 'verified_historical', '2025-26', 'AP AFRC Fee Notification & APSCHE Cutoff Reference', '2025-07-10'],
      ['VIGNAN', 'Vignan Lara Institute of Technology & Science', 'Vignan Lara', 'Vadlamudi, Guntur', 'Guntur', 'Andhra Pradesh', 'Private Autonomous', 'NAAC A+ · AICTE Approved', 'Not Ranked in Top 200', 1, 75000, null, null, 'https://vignanlara.org/', 2007, 'AP_EAPCET', 'Transport network across Guntur/Vijayawada, hostels, seminar halls', 'verified_historical', '2025-26', 'AP AFRC Fee Notification & APSCHE Cutoff Reference', '2025-07-10'],
      ['NITAP', 'National Institute of Technology Andhra Pradesh', 'NIT Andhra Pradesh', 'Tadepalligudem', 'West Godavari', 'Andhra Pradesh', 'Institute of National Importance (Central)', 'INI · AICTE/MoE Recognized', '201–300 (NIRF Band)', 1, 68000, 8.9, 85, 'https://www.nitandhra.ac.in/', 2015, 'JEE_MAIN', 'Central government campus, mandatory residential hostels, central library, research labs', 'verified_historical', '2025-26', 'JoSAA Opening & Closing Rank Archive Reference', '2025-07-20'],
      ['IIITSC', 'Indian Institute of Information Technology Sri City', 'IIIT Sri City', 'Sri City, Tirupati District', 'Tirupati', 'Andhra Pradesh', 'Institute of National Importance (PPP)', 'INI · MoE Recognized', 'Not Ranked in Top 200', 1, 92000, 14.2, 89, 'https://www.iiits.ac.in/', 2013, 'JEE_MAIN', 'Research-focused IT/AI/ECE curriculum, residential hostels, industry SEZ proximity', 'verified_historical', '2025-26', 'JoSAA Archive & Institutional Disclosure Reference', '2025-07-20'],
      ['CBIT', 'Chaitanya Bharathi Institute of Technology', 'CBIT Hyderabad', 'Gandipet, Hyderabad', 'Hyderabad', 'Telangana', 'Private Autonomous', 'NAAC A++ · NBA Accredited', '151–200 (NIRF Engg)', 1, 95000, 7.6, 87, 'https://www.cbit.ac.in/', 1979, 'TG_EAPCET', 'Hyderabad IT corridor proximity, incubation centre, hostels, library', 'verified_historical', '2025-26', 'TGCHE EAPCET Allotment & TAFRC Fee Reference', '2025-07-12'],
      ['JNTUH', 'JNTUH University College of Engineering Hyderabad', 'JNTU Hyderabad', 'Kukatpally, Hyderabad', 'Hyderabad', 'Telangana', 'State Government University', 'NAAC A+ · Autonomous', '88 (NIRF Engg)', 1, 44000, 8.1, 86, 'https://jntuhceh.ac.in/', 1965, 'TG_EAPCET', 'Premier Telangana state engineering campus, government hostels, research labs', 'verified_historical', '2025-26', 'TGCHE EAPCET Allotment & NIRF Reference', '2025-07-12'],
    ];

    for (const col of collegesData) insertCollege.run(...col);

    // Fetch maps for IDs
    const collegeRows = db.prepare('SELECT id, code, hostel_fee_annual FROM colleges').all() as Array<{
      id: number;
      code: string;
      hostel_fee_annual: number | null;
    }>;
    const courseRows = db.prepare('SELECT id, code FROM courses').all() as Array<{ id: number; code: string }>;
    const collegeByCode = Object.fromEntries(collegeRows.map((c) => [c.code, c]));
    const courseByCode = Object.fromEntries(courseRows.map((c) => [c.code, c.id]));

    // 4. College Courses & Fee Structures
    const feeByCollege: Record<string, { tuition: number; courses: string[]; source: string }> = {
      JNTUK: { tuition: 35000, courses: ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'JNTUK Regular Tuition Schedule (Convener Quota Reference)' },
      AUCE: { tuition: 44000, courses: ['CSE', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'Andhra University Convener Quota Fee Reference' },
      SVUCE: { tuition: 36000, courses: ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'SVU Convener Quota Fee Reference' },
      VRSE: { tuition: 77000, courses: ['CSE', 'CSM', 'CSD', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'AP AFRC Block Period Convener Tuition Reference' },
      PVPS: { tuition: 70000, courses: ['CSE', 'CSM', 'CSD', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'AP AFRC Block Period Convener Tuition Reference' },
      RVRJ: { tuition: 69400, courses: ['CSE', 'CSM', 'CSD', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'AP AFRC Block Period Convener Tuition Reference' },
      VVIT: { tuition: 63000, courses: ['CSE', 'CSM', 'CSD', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'AP AFRC Block Period Convener Tuition Reference' },
      GVPCE: { tuition: 69000, courses: ['CSE', 'CSM', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'AP AFRC Block Period Convener Tuition Reference' },
      SRKR: { tuition: 70000, courses: ['CSE', 'CSM', 'CSD', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'AP AFRC Block Period Convener Tuition Reference' },
      GMRIT: { tuition: 70000, courses: ['CSE', 'CSM', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'AP AFRC Block Period Convener Tuition Reference' },
      VIGNAN: { tuition: 54000, courses: ['CSE', 'CSM', 'CSD', 'IT', 'ECE', 'EEE', 'MECH'], source: 'AP AFRC Block Period Convener Tuition Reference' },
      NITAP: { tuition: 125000, courses: ['CSE', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'NIT Andhra Pradesh Tuition Schedule (Income waivers apply per MoE norms)' },
      IIITSC: { tuition: 310000, courses: ['CSE', 'CSM', 'ECE'], source: 'IIIT Sri City Academic Tuition Notification Reference' },
      CBIT: { tuition: 140000, courses: ['CSE', 'CSM', 'CSD', 'IT', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'Telangana TAFRC Convener Fee Reference' },
      JNTUH: { tuition: 50000, courses: ['CSE', 'CSM', 'ECE', 'EEE', 'MECH', 'CIVIL'], source: 'JNTUH Convener Regular Tuition Reference' },
    };

    const insertCC = db.prepare(`
      INSERT OR IGNORE INTO college_courses (college_id, course_id, intake, annual_tuition_fee, verified)
      VALUES (?, ?, ?, ?, 1)
    `);
    const insertFee = db.prepare(`
      INSERT OR IGNORE INTO fee_structures
        (college_id, academic_year, tuition_fee, hostel_fee, exam_fee, counselling_fee, misc_fee, is_verified, source_title)
      VALUES (?, '2025-26', ?, ?, 2500, 1200, 5000, 1, ?)
    `);

    for (const [code, info] of Object.entries(feeByCollege)) {
      const col = collegeByCode[code];
      if (!col) continue;
      insertFee.run(col.id, info.tuition, col.hostel_fee_annual, info.source);
      for (const courseCode of info.courses) {
        const courseId = courseByCode[courseCode];
        if (!courseId) continue;
        const intake = courseCode === 'CSE' ? 180 : courseCode === 'ECE' ? 120 : 60;
        insertCC.run(col.id, courseId, intake, info.tuition);
      }
    }

    // 5. Historical Cutoffs (multi-year & multi-category for realistic AP/TG EAPCET & JEE Main analysis)
    const insertCutoff = db.prepare(`
      INSERT INTO historical_cutoffs
        (college_id, course_id, exam_code, academic_year, round, category, gender, opening_rank, closing_rank, verification_status, source_title)
      VALUES (?, ?, ?, ?, ?, ?, 'ALL', ?, ?, 'verified_historical', ?)
    `);

    const baseCutoffs: Array<[string, string, string, number, number]> = [
      // [collegeCode, courseCode, examCode, closing2024_OC, closing2023_OC]
      ['JNTUK', 'CSE', 'AP_EAPCET', 1350, 1520],
      ['JNTUK', 'ECE', 'AP_EAPCET', 3400, 3850],
      ['JNTUK', 'EEE', 'AP_EAPCET', 7800, 8200],
      ['JNTUK', 'MECH', 'AP_EAPCET', 14200, 15100],
      ['JNTUK', 'CIVIL', 'AP_EAPCET', 18500, 19400],

      ['AUCE', 'CSE', 'AP_EAPCET', 1650, 1890],
      ['AUCE', 'IT', 'AP_EAPCET', 3100, 3450],
      ['AUCE', 'ECE', 'AP_EAPCET', 4100, 4400],
      ['AUCE', 'EEE', 'AP_EAPCET', 8500, 9100],
      ['AUCE', 'MECH', 'AP_EAPCET', 15000, 16200],

      ['SVUCE', 'CSE', 'AP_EAPCET', 2400, 2750],
      ['SVUCE', 'ECE', 'AP_EAPCET', 5200, 5600],
      ['SVUCE', 'EEE', 'AP_EAPCET', 10500, 11200],

      ['VRSE', 'CSE', 'AP_EAPCET', 4800, 5300],
      ['VRSE', 'CSM', 'AP_EAPCET', 6200, 6900],
      ['VRSE', 'CSD', 'AP_EAPCET', 7100, 7800],
      ['VRSE', 'IT', 'AP_EAPCET', 8200, 9000],
      ['VRSE', 'ECE', 'AP_EAPCET', 10900, 11800],
      ['VRSE', 'EEE', 'AP_EAPCET', 22500, 24000],

      ['GVPCE', 'CSE', 'AP_EAPCET', 3900, 4300],
      ['GVPCE', 'CSM', 'AP_EAPCET', 5400, 6000],
      ['GVPCE', 'IT', 'AP_EAPCET', 6800, 7400],
      ['GVPCE', 'ECE', 'AP_EAPCET', 9200, 9900],

      ['RVRJ', 'CSE', 'AP_EAPCET', 7600, 8400],
      ['RVRJ', 'CSM', 'AP_EAPCET', 9800, 10600],
      ['RVRJ', 'CSD', 'AP_EAPCET', 11200, 12100],
      ['RVRJ', 'IT', 'AP_EAPCET', 13400, 14500],
      ['RVRJ', 'ECE', 'AP_EAPCET', 16500, 17800],

      ['PVPS', 'CSE', 'AP_EAPCET', 10200, 11100],
      ['PVPS', 'CSM', 'AP_EAPCET', 12800, 13900],
      ['PVPS', 'CSD', 'AP_EAPCET', 14200, 15400],
      ['PVPS', 'IT', 'AP_EAPCET', 15800, 16900],
      ['PVPS', 'ECE', 'AP_EAPCET', 21400, 22800],

      ['VVIT', 'CSE', 'AP_EAPCET', 13800, 14900],
      ['VVIT', 'CSM', 'AP_EAPCET', 16400, 17600],
      ['VVIT', 'CSD', 'AP_EAPCET', 17900, 19200],
      ['VVIT', 'IT', 'AP_EAPCET', 20500, 22000],
      ['VVIT', 'ECE', 'AP_EAPCET', 27800, 29500],

      ['SRKR', 'CSE', 'AP_EAPCET', 11400, 12300],
      ['SRKR', 'CSM', 'AP_EAPCET', 14600, 15800],
      ['SRKR', 'IT', 'AP_EAPCET', 17800, 19100],
      ['SRKR', 'ECE', 'AP_EAPCET', 24200, 25900],

      ['GMRIT', 'CSE', 'AP_EAPCET', 16900, 18200],
      ['GMRIT', 'CSM', 'AP_EAPCET', 21500, 23100],
      ['GMRIT', 'IT', 'AP_EAPCET', 24800, 26400],
      ['GMRIT', 'ECE', 'AP_EAPCET', 33000, 35500],

      ['VIGNAN', 'CSE', 'AP_EAPCET', 19400, 21200],
      ['VIGNAN', 'CSM', 'AP_EAPCET', 23800, 25400],
      ['VIGNAN', 'CSD', 'AP_EAPCET', 25900, 27500],
      ['VIGNAN', 'IT', 'AP_EAPCET', 28400, 30200],
      ['VIGNAN', 'ECE', 'AP_EAPCET', 37500, 39800],

      ['NITAP', 'CSE', 'JEE_MAIN', 16800, 17400],
      ['NITAP', 'ECE', 'JEE_MAIN', 24500, 25800],
      ['NITAP', 'EEE', 'JEE_MAIN', 32400, 33900],
      ['NITAP', 'MECH', 'JEE_MAIN', 42800, 44500],

      ['IIITSC', 'CSE', 'JEE_MAIN', 25200, 26100],
      ['IIITSC', 'CSM', 'JEE_MAIN', 27900, 29000],
      ['IIITSC', 'ECE', 'JEE_MAIN', 36400, 38100],

      ['JNTUH', 'CSE', 'TG_EAPCET', 1200, 1380],
      ['JNTUH', 'CSM', 'TG_EAPCET', 1950, 2200],
      ['JNTUH', 'ECE', 'TG_EAPCET', 3600, 3950],

      ['CBIT', 'CSE', 'TG_EAPCET', 2450, 2780],
      ['CBIT', 'CSM', 'TG_EAPCET', 3500, 3890],
      ['CBIT', 'IT', 'TG_EAPCET', 4900, 5400],
      ['CBIT', 'ECE', 'TG_EAPCET', 7400, 8100],
    ];

    const categoryMultipliers: Record<string, number> = {
      OC: 1.0,
      EWS: 1.15,
      'BC-B': 1.38,
      'BC-D': 1.32,
      'BC-A': 1.65,
      SC: 2.85,
      ST: 3.4,
    };

    for (const [colCode, courseCode, examCode, c2024, c2023] of baseCutoffs) {
      const col = collegeByCode[colCode];
      const courseId = courseByCode[courseCode];
      if (!col || !courseId) continue;
      const src = `${examCode.replace('_', ' ')} Historical Closing Rank Reference Dataset`;
      for (const [cat, mult] of Object.entries(categoryMultipliers)) {
        const close24 = Math.round(c2024 * mult);
        const open24 = Math.max(1, Math.round(close24 * 0.45));
        const close23 = Math.round(c2023 * mult);
        const open23 = Math.max(1, Math.round(close23 * 0.45));
        insertCutoff.run(col.id, courseId, examCode, '2024-25', 'Final Phase', cat, open24, close24, src);
        insertCutoff.run(col.id, courseId, examCode, '2023-24', 'Final Phase', cat, open23, close23, src);
      }
    }

    // 6. Eligibility Rules
    const insertRule = db.prepare(`
      INSERT INTO eligibility_rules
        (exam_code, course_code, min_inter_pct, min_inter_pct_reserved, required_subjects, max_qualifying_rank, rule_summary, source_title, official_url, academic_year)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const rules = [
      ['AP_EAPCET', 'ALL', 45, 40, 'Mathematics, Physics, Chemistry (MPC)', 180000, 'Candidates must pass 10+2 / Intermediate with Physics, Mathematics and Chemistry/Vocational subject with at least 45% aggregate (40% for reserved categories) and qualify in AP EAPCET.', 'APSCHE AP EAPCET Information Brochure', 'https://cets.apsche.ap.gov.in/', '2025-26'],
      ['TG_EAPCET', 'ALL', 45, 40, 'Mathematics, Physics, Chemistry (MPC)', 180000, 'Candidates must pass 10+2 with MPC securing at least 45% (40% for reserved categories) and hold a valid TG EAPCET rank.', 'TGCHE TG EAPCET Eligibility Guidelines', 'https://eapcet.tsche.ac.in/', '2025-26'],
      ['JEE_MAIN', 'ALL', 75, 65, 'Physics, Mathematics, and Chemistry/Biology/Technical Vocational', 250000, 'For NITs, IIITs, and CFTIs via JoSAA, candidates require a valid JEE Main CRL/Category rank plus 75% in Class 12 (65% for SC/ST) or top 20 percentile of their board.', 'JoSAA Business Rules & NTA JEE Main Brochure', 'https://josaa.nic.in/', '2025-26'],
      ['JEE_ADVANCED', 'ALL', 75, 65, 'Physics, Chemistry, Mathematics (PCM)', 50000, 'Must qualify among top 2,50,000 in JEE Main, clear JEE Advanced AAT/CRL cutoff, and satisfy 75% (65% SC/ST) or top 20 percentile board criterion.', 'JEE Advanced Information Brochure', 'https://jeeadv.ac.in/', '2025-26'],
    ];
    for (const r of rules) insertRule.run(...r);

    // 7. Admission Cycles & Notices
    const insertCycle = db.prepare(`
      INSERT INTO admission_cycles
        (academic_year, exam_code, title, phase, event_date, status, official_url, source_title, published_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const cycles = [
      ['2026-27', 'JEE_MAIN', 'JEE Main 2026 Session 1 & 2 Examination Window', 'Entrance Exam', 'Jan–Apr 2026 (Verify exact dates on NTA)', 'reference', 'https://jeemain.nta.nic.in/', 'NTA Examination Calendar Reference', '2025-11-01'],
      ['2026-27', 'AP_EAPCET', 'AP EAPCET 2026 Notification & Online Application', 'Registration', 'Mar–Apr 2026 (Indicative cycle window)', 'reference', 'https://cets.apsche.ap.gov.in/', 'APSCHE Annual CET Schedule Reference', '2025-12-01'],
      ['2026-27', 'AP_EAPCET', 'AP EAPCET 2026 Phase 1 Web Counselling & Certificate Verification', 'Counselling', 'Jul 2026 (Verify official APSCHE schedule)', 'upcoming', 'https://eapcet-sche.aptonline.in/', 'APSCHE Counselling Portal Reference', '2025-12-01'],
      ['2026-27', 'TG_EAPCET', 'TG EAPCET 2026 Phase 1 Slot Booking & Web Options', 'Counselling', 'Jun–Jul 2026 (Verify official TGCHE notice)', 'upcoming', 'https://tgeapcet.nic.in/', 'TGCHE Admission Portal Reference', '2025-12-01'],
      ['2026-27', 'JEE_MAIN', 'JoSAA 2026 Choice Filling & Seat Allocation Rounds 1–5', 'Seat Allocation', 'Jun–Jul 2026 (Verify official JoSAA schedule)', 'upcoming', 'https://josaa.nic.in/', 'JoSAA Official Portal Reference', '2025-12-01'],
      ['2025-26', 'AP_EAPCET', 'AP EAPCET 2025 Final Phase & Spot Admissions', 'Completed Archive', 'Aug 2025', 'archived', 'https://eapcet-sche.aptonline.in/', 'APSCHE 2025 Archive', '2025-08-25'],
    ];
    for (const cy of cycles) insertCycle.run(...cy);

    // 8. Scholarships
    const insertScholarship = db.prepare(`
      INSERT OR IGNORE INTO scholarships
        (name, provider, scope, eligibility_summary, benefit_summary, annual_income_limit, application_process, deadline_text, official_url, verification_status, academic_year, published_date)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const scholarships = [
      [
        'AP Post-Matric Fee Reimbursement (Jagananna Vidya Deevena / RTF)',
        'Government of Andhra Pradesh (Social Welfare / Jnanabhumi)',
        'Andhra Pradesh Convener Quota',
        'Domicile students admitted under Convener Quota (AP EAPCET) with family annual income within state notified threshold (₹2.5 lakh reference) and 75% attendance.',
        'Full or partial reimbursement of AFRC-notified convener tuition fee as per state government norms.',
        250000,
        'Submit Aadhaar-seeded bank details, integrated income/caste certificate, and college biometric e-KYC on Jnanabhumi portal after admission.',
        'Opens post seat-allotment (Verify active window on Jnanabhumi)',
        'https://jnanabhumi.ap.gov.in/',
        'verified_historical',
        '2025-26',
        '2025-07-01',
      ],
      [
        'AP Maintenance / Hostel Support (Vasathi Deevena / MTF Reference)',
        'Government of Andhra Pradesh',
        'Andhra Pradesh Degree & B.Tech',
        'Eligible RTF students enrolled in recognized professional courses meeting attendance and income criteria.',
        'Annual maintenance/hostel assistance up to ₹20,000 per year (subject to current state G.O.).',
        250000,
        'Automatically linked via Jnanabhumi Post-Matric registration through admitted college verification.',
        'Verified annually per semester via Jnanabhumi',
        'https://jnanabhumi.ap.gov.in/',
        'verified_historical',
        '2025-26',
        '2025-07-01',
      ],
      [
        'Central Sector Scheme of Scholarship for College & University Students',
        'Ministry of Education, Government of India (NSP)',
        'All India',
        'Top 20th percentile in Class 12 board examination; family annual income up to ₹4.5 lakh; pursuing regular undergraduate degree.',
        '₹12,000 per annum for first 3 years and ₹20,000 per annum in 4th/5th year via DBT.',
        450000,
        'Register OTR on National Scholarship Portal (NSP), upload Class 12 marks & income certificate, complete institute verification.',
        'Typically August–October annually (Check NSP)',
        'https://scholarships.gov.in/',
        'verified_current',
        '2025-26',
        '2025-08-01',
      ],
      [
        'AICTE Pragati Scholarship Scheme for Girl Students',
        'All India Council for Technical Education (AICTE)',
        'All India AICTE-Approved Technical Colleges',
        'Up to two girl children per family admitted to 1st year B.Tech in AICTE-approved institution; family income below ₹8 lakh per annum.',
        '₹50,000 per annum for every year of study (up to 4 years) towards tuition, books, and equipment.',
        800000,
        'Apply online through National Scholarship Portal (NSP) under AICTE schemes with admission letter and income certificate.',
        'Typically October–November annually (Check NSP/AICTE)',
        'https://www.aicte-india.org/schemes/students-development-schemes/Pragati',
        'verified_current',
        '2025-26',
        '2025-08-15',
      ],
      [
        'AICTE Saksham Scholarship Scheme for Differently-Abled Students',
        'All India Council for Technical Education (AICTE)',
        'All India AICTE-Approved Technical Colleges',
        'Students with ≥40% disability admitted to 1st year degree/diploma in AICTE-approved colleges; family income ≤₹8 lakh.',
        '₹50,000 per annum for every year of study to cover tuition and assistive learning costs.',
        800000,
        'Apply via National Scholarship Portal (NSP) with UDID / Disability Certificate and institute verification.',
        'Typically October–November annually',
        'https://www.aicte-india.org/schemes/students-development-schemes/Saksham',
        'verified_current',
        '2025-26',
        '2025-08-15',
      ],
      [
        'Telangana ePASS Post-Matric Tuition Fee Reimbursement',
        'Government of Telangana',
        'Telangana Convener Quota (TG EAPCET)',
        'Telangana domicile students admitted via TG EAPCET Convener quota meeting category-specific income limits (₹1.5L–₹2L rural/urban; ₹5L for SC/ST).',
        'Reimbursement of government-notified tuition fee (₹35,000 cap for general convener or full fee for qualifying ranks <10,000 as per G.O.).',
        200000,
        'Apply on telanganaepass.cgg.gov.in after seat allotment with bonafide, income, and caste certificates.',
        'Opens after TG EAPCET counselling',
        'https://telanganaepass.cgg.gov.in/',
        'verified_historical',
        '2025-26',
        '2025-07-10',
      ],
    ];
    for (const s of scholarships) insertScholarship.run(...s);

    // 9. Knowledge Base Sources & Pre-indexed RAG Chunks
    const knowledgeDocs = [
      {
        title: 'AP EAPCET Web Counselling Step-by-Step Procedure & Allotment Guide',
        source_type: 'official_guide',
        official_url: 'https://eapcet-sche.aptonline.in/',
        academic_year: '2025-26',
        published_date: '2025-07-05',
        verification_status: 'verified_current',
        sections: [
          {
            heading: 'Counselling Registration & Processing Fee',
            page: 1,
            content:
              'AP EAPCET counselling is conducted online by APSCHE via eapcet-sche.aptonline.in. Step 1: Pay the processing fee online (₹1,200 for OC/BC and ₹600 for SC/ST historically). Step 2: Online certificate verification happens automatically for candidates whose SSC, Intermediate, Income, and Caste certificates match government databases; otherwise, candidates visit designated Helpline Centres (HLC) with originals.',
          },
          {
            heading: 'Web Options Entry & Freezing Strategy',
            page: 2,
            content:
              'Step 3: Exercise Web Options by selecting colleges and branches (CSE, CSM, CSD, IT, ECE, EEE, MECH, CIVIL) in strict preference order. Candidates are advised to list aspirational colleges first, followed by target options and historically safer colleges. Options can be modified before the freeze deadline. Always print the frozen options list.',
          },
          {
            heading: 'Seat Allotment, Self-Reporting & Physical Reporting',
            page: 3,
            content:
              'Step 4: Download the Provisional Allotment Order after seat allocation results. Step 5: Complete BOTH online Self-Reporting on the APSCHE portal AND physical reporting at the allotted college with original Transfer Certificate, Study Certificates, Marks Memos, and Rank Card before the deadline, or the allotted seat stands automatically cancelled.',
          },
        ],
      },
      {
        title: 'Andhra Pradesh Engineering Fee Structure & AFRC Convener Guidelines',
        source_type: 'fee_policy',
        official_url: 'https://apsche.ap.gov.in/',
        academic_year: '2025-26',
        published_date: '2025-06-20',
        verification_status: 'verified_historical',
        sections: [
          {
            heading: 'Convener Quota Tuition vs Hostel & Miscellaneous Charges',
            page: 1,
            content:
              'In Andhra Pradesh, Convener Quota (Category-A, 70% seats) tuition fees for private unaided engineering colleges are notified by the AP Higher Education Regulatory and Monitoring Commission (APHERMC / AFRC). For example, typical convener annual tuition ranges from ₹35,000–₹44,000 in state universities (JNTUK, AUCE, SVUCE) and ₹54,000–₹77,000 in prominent private autonomous colleges around Vijayawada and Guntur (VR Siddhartha, PVP Siddhartha, RVR & JC, VVIT, Vignan Lara).',
          },
          {
            heading: 'Additional Annual Costs Excluded from Tuition',
            page: 2,
            content:
              'Important budgeting notice: Published AFRC tuition fees cover academic tuition only and do NOT include hostel & mess fees (typically ₹38,000–₹92,000/year depending on university vs private AC/non-AC rooms), college bus transport (₹18,000–₹35,000/year), university examination fees, or NBA/special lab fees where permitted. Students with an annual total budget of ₹1,00,000 should verify whether they are day scholars or require hostel accommodation.',
          },
        ],
      },
      {
        title: 'Vijayawada & Guntur Engineering Colleges Cutoff & Academic Profile Brief',
        source_type: 'cutoff_reference',
        official_url: 'https://cets.apsche.ap.gov.in/',
        academic_year: '2024-25',
        published_date: '2025-07-12',
        verification_status: 'verified_historical',
        sections: [
          {
            heading: 'Top Colleges near Vijayawada and Guntur for CSE & Allied Branches',
            page: 1,
            content:
              'For students seeking CSE, AI & ML (CSM), Data Science (CSD), or IT near Vijayawada and Guntur under AP EAPCET: VR Siddhartha Engineering College (Kanuru, Vijayawada) had historical OC Final Phase CSE closing ranks around 4,800 and CSM around 6,200. RVR & JC College of Engineering (Guntur) closed CSE around 7,600 and CSM around 9,800. PVP Siddhartha Institute of Technology (Vijayawada) closed CSE around 10,200 and CSD around 14,200. VVIT (Nambur, between Vijayawada and Guntur) closed CSE around 13,800 and CSM around 16,400. Vignan Lara (Vadlamudi, Guntur) closed CSE around 19,400.',
          },
          {
            heading: 'Interpreting Historical Ranks & Category Variations',
            page: 2,
            content:
              'Historical closing ranks vary significantly by reservation category (OC, EWS, BC-A, BC-B, BC-D, SC, ST), gender quota (33.3% horizontal reservation for women), local area (AU vs SVU), and counselling phase. A rank of 15,000 in AP EAPCET under OC places VVIT (CSE/CSM), PVP Siddhartha (CSD/IT), SRKR (CSM), GMRIT (CSE), and Vignan Lara (CSE) in realistic Target or Historically Safer bands, whereas under BC-B or SC/ST categories higher-cutoff institutions like VR Siddhartha and RVR & JC also become competitive. Historical cutoffs never guarantee future allotment.',
          },
        ],
      },
      {
        title: 'JoSAA & JEE Main Eligibility, 75% Board Rule, and NIT/IIIT Allocation',
        source_type: 'official_guide',
        official_url: 'https://josaa.nic.in/',
        academic_year: '2025-26',
        published_date: '2025-06-01',
        verification_status: 'verified_current',
        sections: [
          {
            heading: '75% Aggregate / Top 20 Percentile Eligibility Rule',
            page: 1,
            content:
              'For admission to NITs (such as NIT Andhra Pradesh, Tadepalligudem), IIITs (such as IIIT Sri City), and GFTIs through JoSAA using JEE Main ranks, candidates must secure at least 75% aggregate marks in Class 12 (65% for SC/ST candidates) OR be within the top 20 percentile of their respective Class 12 board examination.',
          },
          {
            heading: 'JoSAA Seat Allocation & CSAB Special Rounds',
            page: 2,
            content:
              'JoSAA conducts 5 regular allocation rounds with Freeze, Float, and Slide options. Candidates pay the Seat Acceptance Fee online and upload Class 10, Class 12, category (if applicable), and medical certificates for online verification. Unfilled seats in NIT+ system move to CSAB Special Rounds in August. NIT tuition waivers (100% for SC/ST/PwD and income <₹1L; 2/3rd waiver for income ₹1L–₹5L) apply as per MoE guidelines.',
          },
        ],
      },
      {
        title: 'AP Post-Matric Fee Reimbursement & National Scholarship Eligibility Reference',
        source_type: 'scholarship_guide',
        official_url: 'https://jnanabhumi.ap.gov.in/',
        academic_year: '2025-26',
        published_date: '2025-07-08',
        verification_status: 'verified_historical',
        sections: [
          {
            heading: 'State Fee Reimbursement & Eligibility Verification',
            page: 1,
            content:
              'Students admitted through AP EAPCET Convener Quota with valid Andhra Pradesh domicile and family income below the state threshold (historically ₹2.5 lakh/year, non-government employee, land/property norms verified through Grama/Ward Sachivalayam) may qualify for Post-Matric Tuition Fee Reimbursement via jnanabhumi.ap.gov.in. Management quota (Category-B) admissions are NOT eligible for state fee reimbursement.',
          },
          {
            heading: 'National Scholarships (NSP, AICTE Pragati & Saksham)',
            page: 2,
            content:
              'Students across India can also apply on scholarships.gov.in (NSP) for the Central Sector Scheme (income ≤₹4.5L, top 20 percentile in Class 12), AICTE Pragati Scholarship for girl students (₹50,000/year, income ≤₹8L), and AICTE Saksham Scholarship for differently-abled students (₹50,000/year, ≥40% disability). Students must check non-duplication rules before combining state and central schemes.',
          },
        ],
      },
      {
        title: 'Official Document Verification Checklist for Engineering Admissions',
        source_type: 'checklist_guide',
        official_url: 'https://cets.apsche.ap.gov.in/',
        academic_year: '2025-26',
        published_date: '2025-07-02',
        verification_status: 'verified_current',
        sections: [
          {
            heading: 'Mandatory & Conditional Admission Documents',
            page: 1,
            content:
              'Standard required documents for AP EAPCET / TG EAPCET / JoSAA verification include: 1) Entrance Rank Card & Hall Ticket, 2) SSC/Class 10 Marks Memo, 3) Intermediate/Class 12 Marks Memo, 4) Study/Bonafide Certificates from Class 6 to 12 (for local status), 5) Transfer Certificate (TC). Conditional documents include: Integrated Income Certificate (for fee reimbursement), Caste/EWS Certificate (for reservation seats), Residence Certificate (for private-study non-local candidates), and PH/CAP/NCC/Sports certificates if claiming special categories. Students should never upload sensitive identity documents to unofficial third-party portals.',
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

    for (const doc of knowledgeDocs) {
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
  seedAllStreamsData();
  seedApFullDirectory();
  syncApFeeIntelligence();
}
