// Demo people. Passwords are the same for everyone (demo only).
export const DOMAIN = 'srisriuniversity.edu.in';
export const PASSWORD = 'Ssu@2026!';

const mob = (i) => `+91 9${String(437000000 + i * 7919).slice(0, 9)}`;

export const STAFF = [
  { key: 'superadmin', email: `superadmin@${DOMAIN}`, name: 'Dr. Ashok Kumar Tripathy', roles: ['super_admin'], gender: 'male' },
  { key: 'admin', email: `admin.olcell@${DOMAIN}`, name: 'Sunita Mohapatra', roles: ['admin'], gender: 'female' },
  { key: 'f1', email: `faculty.anjali@${DOMAIN}`, name: 'Dr. Anjali Mishra', roles: ['faculty'], gender: 'female' },
  { key: 'f2', email: `faculty.rajesh@${DOMAIN}`, name: 'Prof. Rajesh Pattnaik', roles: ['faculty'], gender: 'male' },
  { key: 'f3', email: `faculty.priya@${DOMAIN}`, name: 'Dr. Priya Nair', roles: ['faculty'], gender: 'female' },
  { key: 'f4', email: `faculty.sandeep@${DOMAIN}`, name: 'Dr. Sandeep Mohanty', roles: ['faculty'], gender: 'male' },
  { key: 'f5', email: `faculty.kavita@${DOMAIN}`, name: 'Dr. Kavita Rao', roles: ['faculty'], gender: 'female' },
  { key: 'f6', email: `faculty.debasish@${DOMAIN}`, name: 'Prof. Debasish Sahoo', roles: ['faculty', 'mentor'], gender: 'male' },
  { key: 'm1', email: `mentor.suresh@${DOMAIN}`, name: 'Suresh Kumar Das', roles: ['mentor'], gender: 'male' },
  { key: 'm2', email: `mentor.lakshmi@${DOMAIN}`, name: 'Lakshmi Menon', roles: ['mentor'], gender: 'female' },
  { key: 'm3', email: `mentor.arun@${DOMAIN}`, name: 'Arun Behera', roles: ['mentor'], gender: 'male' },
  { key: 'e1', email: `evaluator.meera@${DOMAIN}`, name: 'Dr. Meera Iyer', roles: ['evaluator'], gender: 'female' },
  { key: 'e2', email: `evaluator.vikram@${DOMAIN}`, name: 'Vikram Singh', roles: ['evaluator'], gender: 'male' },
  { key: 'p1', email: `proctor.ravi@${DOMAIN}`, name: 'Ravi Shankar Panda', roles: ['proctor'], gender: 'male' },
].map((s, i) => ({ ...s, mobile: mob(100 + i) }));

export const FACULTY_KEYS = ['f1', 'f2', 'f3', 'f4', 'f5', 'f6'];
export const MENTOR_KEYS = ['m1', 'm2', 'm3', 'f6'];

const STUDENT_NAMES = [
  ['Aarav Sharma', 'male'], ['Ananya Patnaik', 'female'], ['Rohan Mehta', 'male'], ['Sneha Mohanty', 'female'],
  ['Ishaan Verma', 'male'], ['Priyanka Dash', 'female'], ['Karthik Raman', 'male'], ['Nandini Sahu', 'female'],
  ['Siddharth Jena', 'male'], ['Pooja Agarwal', 'female'], ['Aditya Nayak', 'male'], ['Ritika Choudhury', 'female'],
  ['Manish Tiwari', 'male'], ['Swati Panda', 'female'], ['Nikhil Reddy', 'male'], ['Debashree Mishra', 'female'],
  ['Harsh Gupta', 'male'], ['Meghna Pillai', 'female'], ['Abhishek Routray', 'male'], ['Tanvi Kulkarni', 'female'],
  ['Varun Khanna', 'male'], ['Shreya Das', 'female'], ['Pranav Joshi', 'male'], ['Lipsa Samantaray', 'female'],
  ['Rahul Biswal', 'male'], ['Aishwarya Rao', 'female'], ['Gaurav Mallick', 'male'], ['Sunayana Behera', 'female'],
  ['Deepak Pradhan', 'male'], ['Kavya Srinivasan', 'female'], ['Arjun Mohapatra', 'male'], ['Ipsita Swain', 'female'],
  ['Saurabh Dubey', 'male'], ['Riya Sen', 'female'], ['Tushar Parida', 'male'], ['Neha Bhattacharya', 'female'],
  ['Omkar Sethi', 'male'], ['Bhavana Hegde', 'female'], ['Yash Chandra', 'male'], ['Madhusmita Rout', 'female'],
];

const CITIES = ['Cuttack', 'Bhubaneswar', 'Puri', 'Rourkela', 'Sambalpur', 'Berhampur', 'Kolkata', 'Hyderabad', 'Pune', 'Visakhapatnam'];

/**
 * Lifecycle plan for the 40 students (index 1..40):
 *  01-04  applicants only (APPLICANT / VERIFIED / SHORTLISTED / FEE_PAID)
 *  05-29  MBA Jul-2026, semester 1, ACTIVE            (25)
 *  30-35  MBA Jan-2026 — completed exam cycle: 30-34 promoted to sem 2 (ACTIVE), 35 BACKLOG (6)
 *  36-38  MCA Jul-2026, ACTIVE                         (3)
 *  39     BBA Jan-2023, GRADUATED (with certificates)
 *  40     BBA Jan-2023, ALUMNI
 */
export const STUDENTS = STUDENT_NAMES.map(([name, gender], idx) => {
  const n = idx + 1;
  const id = String(n).padStart(2, '0');
  let plan;
  if (n <= 4) plan = { kind: 'applicant', appStatus: ['APPLICANT', 'VERIFIED', 'SHORTLISTED', 'FEE_PAID'][n - 1], program: n <= 2 ? 'MBA' : 'BBA', batch: 'Jul-2026' };
  else if (n <= 29) plan = { kind: 'active', program: 'MBA', batch: 'Jul-2026' };
  else if (n <= 35) plan = { kind: 'examcycle', program: 'MBA', batch: 'Jan-2026', backlog: n === 35 };
  else if (n <= 38) plan = { kind: 'active', program: 'MCA', batch: 'Jul-2026' };
  else plan = { kind: 'graduate', program: 'BBA', batch: 'Jan-2023', status: n === 39 ? 'GRADUATED' : 'ALUMNI' };
  // learning pace for engagement data
  const pace = n % 7 === 0 ? 'fast' : n % 5 === 0 ? 'slow' : 'normal';
  // students 11, 17, 23, 28 have not logged in for >14 days (dropout risk demo)
  const staleLogin = [11, 17, 23, 28].includes(n);
  return {
    n, key: `student${id}`, email: `student${id}@${DOMAIN}`, name, gender, mobile: mob(n),
    city: CITIES[n % CITIES.length], dob: `${1998 + (n % 6)}-${String(1 + (n % 12)).padStart(2, '0')}-${String(1 + (n % 27)).padStart(2, '0')}`,
    category: ['GEN', 'OBC', 'SC', 'ST', 'GEN'][n % 5], plan, pace, staleLogin,
  };
});
