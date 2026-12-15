// Data for seed/seed-testing.mjs: a 2-semester programme for end-to-end testing (Semester 1 → promotion →
// Semester 2 → degree), its learners, and MBA semester-2 courses. Questions are written with the correct option
// FIRST; the seed rotates options so the answer key varies (it is printed and written to docs/TEST_ANSWER_KEY.md).

export const PASSWORD = 'Ssu@2026!';
export const DOMAIN = 'srisriuniversity.edu.in';

export const PGDBA = {
  code: 'PGDBA',
  name: 'Post Graduate Diploma in Business Analytics (Online)',
  level: 'PG',
  duration_semesters: 2,
  total_credits: 24,
  per_sem_credits: 12,
  fee_total: 60000,
  description: 'One-year online PG Diploma: statistics, spreadsheet analytics, predictive analytics and data storytelling. Two semesters; pass every course to move on.',
  eligibility_criteria: { required_level: 'graduation', min_graduation_percent: 45, note: 'Any discipline' },
  promotion_rules: { min_credit_percent: 50, max_backlogs: 0, no_fee_dues: true },
  degree_rules: { all_semesters_passed: true, project_required: false, no_dues: true, min_duration_semesters: 2 },
};

/** [subject code, name, semester, faculty email local-part, module title, chapters[{ title, notes, questions[[text, correct, ...wrong]] }]] */
export const PGDBA_SUBJECTS = [
  {
    code: 'PGDBA101', name: 'Business Statistics', semester: 1, faculty: 'faculty.anjali', module: 'Unit 1: Describing data',
    chapters: [
      { title: 'Data types and measurement', notes: ['Data are **categorical** (city, product) or **numerical** (sales, time).', 'Measurement scales: nominal, ordinal (ranked), interval and ratio (true zero, e.g. income).', 'Primary data are collected by you; secondary data come from someone else.'],
        questions: [
          ['Which of these is a categorical (qualitative) variable?', "Customer's city", 'Monthly sales in ₹', 'Number of orders', 'Delivery time in minutes'],
          ['Rating a hotel Poor / Average / Good / Excellent uses which scale?', 'Ordinal', 'Nominal', 'Interval', 'Ratio'],
          ['Which variable is measured on a ratio scale?', 'Annual income in ₹', 'Temperature in °C', 'Shirt size S/M/L', 'PIN code'],
          ['Data the analyst collects first-hand, e.g. through a survey, are called:', 'Primary data', 'Secondary data', 'Meta data', 'Panel data'],
        ] },
      { title: 'Measures of central tendency', notes: ['**Mean** = sum ÷ count; sensitive to extreme values.', '**Median** = middle value after sorting; robust to outliers.', '**Mode** = most frequent value.'],
        questions: [
          ['The mean of 4, 6, 8 and 10 is:', '7', '6', '8', '28'],
          ['The median of 3, 9, 4, 12, 7 is:', '7', '4', '9', '12'],
          ['Which measure is least affected by a few extremely large incomes?', 'Median', 'Mean', 'Range', 'Sum'],
          ['The value that occurs most often in a data set is the:', 'Mode', 'Mean', 'Median', 'Midrange'],
        ] },
      { title: 'Measures of dispersion', notes: ['**Range** = maximum − minimum.', '**Standard deviation** measures spread around the mean; adding a constant does not change it.', '**Coefficient of variation** = SD ÷ mean, to compare variability across units.'],
        questions: [
          ['The range of 12, 5, 20, 8 is:', '15', '8', '12', '20'],
          ['Standard deviation measures:', 'The spread of values around the mean', 'The central value', 'The most frequent value', 'The total of all values'],
          ['If every value in a data set is increased by 10, the standard deviation:', 'Stays the same', 'Increases by 10', 'Doubles', 'Becomes zero'],
          ['Coefficient of variation is useful to compare:', 'Relative variability of data sets with different units', 'Two means only', 'Medians', 'Frequencies'],
        ] },
    ],
  },
  {
    code: 'PGDBA102', name: 'Spreadsheet Analytics', semester: 1, faculty: 'faculty.priya', module: 'Unit 1: Working with data in spreadsheets',
    chapters: [
      { title: 'Cleaning and structuring data', notes: ['One row = one record; one column = one variable.', 'Use **TRIM** to remove extra spaces, remove duplicates before analysis.', 'Store dates as real dates, not text, so they sort and calculate correctly.'],
        questions: [
          ['In a well-structured data table, each row should represent:', 'One record (observation)', 'One variable', 'One chart', 'One formula'],
          ['Which function removes extra spaces from text?', 'TRIM', 'CLEAN', 'LEN', 'PROPER'],
          ['Duplicate customer rows should be:', 'Identified and removed or merged before analysis', 'Always ignored', 'Coloured red only', 'Converted to charts'],
          ['Storing dates as text (e.g. "12-Mar") mainly causes:', 'Wrong sorting and failed date calculations', 'Faster formulas', 'Smaller files', 'Better charts'],
        ] },
      { title: 'Lookups and pivot tables', notes: ['**XLOOKUP / VLOOKUP** fetch a value from another table by a key (use exact match).', '**Pivot tables** summarise data by category, e.g. sales by region.', '**SUMIFS** adds values that meet one or more conditions.'],
        questions: [
          ['XLOOKUP / VLOOKUP is used to:', 'Find a value from another table using a key', 'Draw a chart', 'Sort a column', 'Protect a sheet'],
          ['A pivot table is best for:', 'Summarising data by categories, e.g. sales by region', 'Typing raw data', 'Writing macros', 'Spell-checking'],
          ['VLOOKUP with FALSE (0) as the last argument looks for:', 'An exact match', 'An approximate match', 'The largest value', 'A blank cell'],
          ['SUMIFS adds values that:', 'Meet one or more conditions', 'Are formatted bold', 'Are in hidden rows', 'Are text'],
        ] },
      { title: 'Charts and dashboards', notes: ['Trends over time → **line chart**; parts of a whole (few parts) → pie.', 'A dashboard shows a few key metrics that drive decisions.', 'Conditional formatting highlights values that need attention.'],
        questions: [
          ['To show the trend of monthly sales over a year, the best chart is:', 'Line chart', 'Pie chart', 'Scatter of names', 'Table only'],
          ['A dashboard should mainly show:', 'A few key metrics that support decisions', 'Every raw transaction', 'Decorative images', 'Formulas'],
          ['A pie chart works best when:', 'A few parts make up a whole', 'There are 20+ categories', 'Showing change over time', 'Comparing two variables'],
          ['Conditional formatting in a dashboard is used to:', 'Highlight values that need attention', 'Hide data', 'Delete errors', 'Print faster'],
        ] },
    ],
  },
  {
    code: 'PGDBA201', name: 'Predictive Analytics', semester: 2, faculty: 'faculty.anjali', module: 'Unit 1: Regression and forecasting',
    chapters: [
      { title: 'Correlation and simple regression', notes: ['Correlation (−1 to +1) measures linear association; it does **not** prove causation.', 'In y = a + bx, the slope b is the change in y per unit change in x.', 'R² is the share of variation in y explained by the model.'],
        questions: [
          ['A correlation coefficient of −0.9 indicates:', 'A strong negative linear relationship', 'No relationship', 'A weak positive relationship', 'That one variable causes the other'],
          ['In y = a + bx, the slope b tells us:', 'The change in y for a one-unit increase in x', 'The value of y when x is 0', 'The error of the model', 'The number of observations'],
          ['Correlation between two variables proves:', 'Nothing about causation by itself', 'That x causes y', 'That y causes x', 'That both are independent'],
          ['R² of 0.80 in a regression means:', '80% of the variation in y is explained by the model', 'Every prediction is 80% accurate', 'x and y are 80% equal', 'There are 80 observations'],
        ] },
      { title: 'Multiple regression', notes: ['Multiple regression uses two or more predictors.', 'Highly correlated predictors cause **multicollinearity**.', 'Dummy variables bring categories (e.g. region) into the model; validate on a hold-out set.'],
        questions: [
          ['Multiple regression uses:', 'Two or more predictor variables', 'Only one predictor', 'No predictors', 'Only categorical outcomes'],
          ['When predictors are highly correlated with each other, the problem is called:', 'Multicollinearity', 'Heteroscedasticity', 'Seasonality', 'Normalisation'],
          ['A dummy variable is used to include:', 'A categorical predictor such as region', 'A missing value', 'A duplicate row', 'A chart'],
          ['To check a model on data it has not seen, analysts use:', 'A hold-out (test) data set', 'The same training data', 'A larger font', 'A pie chart'],
        ] },
      { title: 'Time-series forecasting', notes: ['Components: **trend**, **seasonality** (e.g. Diwali sales), noise.', 'A moving average smooths short-term ups and downs.', 'MAPE = average percentage forecast error.'],
        questions: [
          ['A pattern that repeats every year (e.g. Diwali sales) is called:', 'Seasonality', 'Trend', 'Noise', 'Outlier'],
          ['A 3-month moving average smooths data by:', 'Averaging each value with its neighbouring months', 'Deleting months', 'Doubling values', 'Sorting values'],
          ['MAPE measures:', 'The average percentage error of forecasts', 'The number of forecasts', 'Correlation', 'Sample size'],
          ['The long-run upward or downward movement in a time series is the:', 'Trend', 'Season', 'One-week cycle', 'Residual'],
        ] },
    ],
  },
  {
    code: 'PGDBA202', name: 'Data Visualisation and Storytelling', semester: 2, faculty: 'faculty.priya', module: 'Unit 1: Telling stories with data',
    chapters: [
      { title: 'Choosing the right chart', notes: ['Compare categories → bar chart; relationship → scatter; distribution → histogram.', 'A truncated axis can exaggerate small differences.'],
        questions: [
          ['To compare sales across 5 regions at one point in time, use:', 'A bar chart', 'A line chart over 10 years', 'A pie with 20 slices', 'A world map'],
          ['A scatter plot is used to show:', 'The relationship between two numeric variables', 'Parts of a whole', 'A single total', 'Text comments'],
          ['A truncated y-axis on a bar chart can:', 'Exaggerate small differences', 'Always improve accuracy', 'Remove bias', 'Add data'],
          ['Which chart shows the distribution of a single numeric variable?', 'Histogram', 'Pie chart', 'Org chart', 'Gantt chart'],
        ] },
      { title: 'Designing dashboards', notes: ['Put the most important metric top-left.', 'Use few colours; never rely on colour alone; add labels or a data table.', 'Filters let users focus on a region, period or segment.'],
        questions: [
          ['The most important metric on a dashboard should be placed:', 'Top-left, where the eye starts', 'Bottom-right in small text', 'On a hidden tab', 'In the footer'],
          ['Using too many colours on a dashboard:', 'Distracts and hides the key message', 'Always helps understanding', 'Is required by law', 'Makes it load faster'],
          ['Filters on a dashboard let users:', 'Focus on a region, period or segment', 'Edit raw data', 'Delete charts', 'Change formulas'],
          ['An accessible chart should:', 'Not rely on colour alone and include labels or a data table', 'Use red and green only', 'Hide the numbers', 'Use 3D effects'],
        ] },
      { title: 'Presenting insights to managers', notes: ['Lead with the key message and the decision needed.', 'Annotate what the reader should notice.', 'Apply the "so what?" test: every insight should lead to an action.'],
        questions: [
          ['A good data story starts with:', 'The key message or recommendation', 'All the raw data', 'Your software settings', 'A list of formulas'],
          ['When presenting to senior managers you should:', 'Lead with the decision needed and its impact', 'Show every chart you made', 'Read the table cell by cell', 'Avoid conclusions'],
          ['Annotations on a chart are used to:', 'Point out what the reader should notice', 'Hide outliers', 'Add decoration', 'Replace the title'],
          ['The "so what?" test checks whether:', 'Each insight leads to an action or decision', 'The chart is colourful', 'The file is small', 'The data set is large'],
        ] },
    ],
  },
];

/** Learners. `cohort`: 'sem1' (Jul-2026, semester 1) or 'sem2' (Jan-2026, passed semester 1). `exam1`: correct answers out of 10 in the Semester-1 exams (sem2 cohort). `progress`: share of current-semester content completed. */
export const PGDBA_LEARNERS = [
  { local: 'arjun.sem1', name: 'Arjun Patnaik', gender: 'male', cohort: 'sem1', progress: 0.35, main: true },
  { local: 'sneha.mohapatra', name: 'Sneha Mohapatra', gender: 'female', cohort: 'sem1', progress: 0.85 },
  { local: 'rahul.behera', name: 'Rahul Behera', gender: 'male', cohort: 'sem1', progress: 0.15 },
  { local: 'pooja.nayak', name: 'Pooja Nayak', gender: 'female', cohort: 'sem1', progress: 0.5 },
  { local: 'deepak.sahoo', name: 'Deepak Sahoo', gender: 'male', cohort: 'sem1', progress: 0, stale: true },
  { local: 'kavya.sem2', name: 'Kavya Mishra', gender: 'female', cohort: 'sem2', exam1: 9, progress: 0.35, main: true },
  { local: 'aditya.rath', name: 'Aditya Rath', gender: 'male', cohort: 'sem2', exam1: 8, progress: 0.6 },
  { local: 'ipsita.panda', name: 'Ipsita Panda', gender: 'female', cohort: 'sem2', exam1: 7, progress: 0.4 },
  { local: 'manas.jena', name: 'Manas Jena', gender: 'male', cohort: 'sem2', exam1: 7, progress: 0.2 },
  { local: 'subhashree.das', name: 'Subhashree Das', gender: 'female', cohort: 'sem2', exam1: 3, progress: 0.1 },
];

/** MBA semester-2 courses (the MBA Jan-2026 cohort was promoted to semester 2 by the base seed). */
export const MBA_SEM2 = [
  { code: 'MBA201', name: 'Financial Management', faculty: 'faculty.rajesh', chapters: ['Time value of money', 'Capital budgeting'] },
  { code: 'MBA202', name: 'Human Resource Management', faculty: 'faculty.kavita', chapters: ['Recruitment and selection', 'Performance management'] },
  { code: 'MBA203', name: 'Operations Management', faculty: 'faculty.sandeep', chapters: ['Process design', 'Inventory management'] },
];
