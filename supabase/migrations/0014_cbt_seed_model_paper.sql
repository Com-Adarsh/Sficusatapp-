-- CBT seed: "SFI CUSAT CAT Model Paper 1".
--
-- 30 practice questions written by the SFI CUSAT unit in the CUSAT CAT
-- format (single correct answer, four options, +4 / -1 / 0, Physics then
-- Chemistry then Mathematics). It is marked kind = 'model' so it is never
-- presented as an actual previous year paper. Real CUSAT CAT papers are added
-- the same way with kind = 'pyq', year and session set; see
-- supabase/seed/README.md.
--
-- Idempotent: nothing is inserted if the paper slug already exists.

with paper as (
  insert into public.cbt_papers (slug, exam, title, kind, description, source_note, duration_minutes, marks_correct, marks_wrong, status)
  values (
    'cusat-cat-model-1', 'CUSAT CAT', 'CUSAT CAT Model Paper 1', 'model',
    'A short full-syllabus model paper in the CUSAT CAT pattern: Physics, Chemistry and Mathematics, single correct answer, +4 for correct and -1 for wrong.',
    'Written by the SFI CUSAT academic team in the CUSAT CAT format. Not an official CUSAT paper.',
    40, 4, 1, 'published')
  on conflict (slug) do nothing
  returning id
),
src (subject, position, topic, question_text, options, correct_option, solution) as (
  values
  -- Physics ---------------------------------------------------------------
  ('physics', 1, 'Thermal radiation',
   'The wavelength of maximum emission from the Sun is 500 nm and its surface temperature is about 6000 K. A star emits most strongly at 400 nm. Its surface temperature is',
   '["4800 K", "6000 K", "7500 K", "9000 K"]', 'C',
   'Wien''s displacement law: $\lambda_m T$ is constant, so $T_{star} = 6000 \times \frac{500}{400} = 7500$ K.'),
  ('physics', 2, 'Oscillations',
   'A mass $m$ hung from a light spring oscillates with frequency $f$. When it is replaced by a mass $4m$, the new frequency is',
   '["$4f$", "$2f$", "$f/4$", "$f/2$"]', 'D',
   '$f = \frac{1}{2\pi}\sqrt{k/m}$, so $f \propto 1/\sqrt{m}$. Quadrupling the mass halves the frequency.'),
  ('physics', 3, 'Alternating current',
   'A capacitor has reactance $X_C$. If the frequency is doubled and the capacitance is halved, the reactance becomes',
   '["$X_C$", "$X_C/4$", "$2X_C$", "$4X_C$"]', 'A',
   '$X_C = \frac{1}{2\pi f C}$. Doubling $f$ and halving $C$ leaves the product $fC$ unchanged.'),
  ('physics', 4, 'Projectile motion',
   'A ball is thrown with speed 20 m/s at the angle that gives maximum horizontal range. Taking $g = 10\ \text{m/s}^2$, the range is',
   '["20 m", "40 m", "80 m", "10 m"]', 'B',
   'Maximum range occurs at 45°: $R = u^2/g = 400/10 = 40$ m.'),
  ('physics', 5, 'Current electricity',
   'Resistors of 6 Ω and 3 Ω are connected in parallel across an ideal 12 V battery. The current drawn from the battery is',
   '["1.33 A", "2 A", "6 A", "4 A"]', 'C',
   'Equivalent resistance $= \frac{6 \times 3}{6 + 3} = 2\ \Omega$, so $I = 12/2 = 6$ A.'),
  ('physics', 6, 'Dual nature of matter',
   'The de Broglie wavelength of an electron accelerated from rest through a potential difference of 100 V is approximately',
   '["0.123 Å", "1.23 Å", "12.3 Å", "123 Å"]', 'B',
   'For an electron, $\lambda = \frac{12.27}{\sqrt{V}}$ Å $= \frac{12.27}{10} \approx 1.23$ Å.'),
  ('physics', 7, 'Ray optics',
   'An object is placed 30 cm in front of a convex lens of focal length 20 cm. The image is formed at a distance of',
   '["12 cm", "30 cm", "90 cm", "60 cm"]', 'D',
   'Lens formula $\frac{1}{v} - \frac{1}{u} = \frac{1}{f}$ with $u = -30$ cm, $f = 20$ cm gives $\frac{1}{v} = \frac{1}{20} - \frac{1}{30} = \frac{1}{60}$, so $v = 60$ cm.'),
  ('physics', 8, 'Gravitation',
   'A planet has the same density as the Earth but twice its radius. If the escape velocity on Earth is 11.2 km/s, the escape velocity on the planet is',
   '["22.4 km/s", "11.2 km/s", "15.8 km/s", "5.6 km/s"]', 'A',
   '$v_e = \sqrt{2GM/R}$ and $M \propto \rho R^3$, so $v_e \propto R\sqrt{\rho}$. Doubling $R$ doubles $v_e$ to 22.4 km/s.'),
  ('physics', 9, 'Nuclear physics',
   'A radioactive sample has a half-life of 10 days. The fraction of the original nuclei left undecayed after 30 days is',
   '["1/3", "1/6", "1/8", "1/9"]', 'C',
   '30 days is three half-lives, so the fraction left is $(1/2)^3 = 1/8$.'),
  ('physics', 10, 'Magnetic effects of current',
   'The magnetic field at the centre of a circular loop is $B$. If the current is doubled and the radius is halved, the field at the centre becomes',
   '["$B/4$", "$4B$", "$2B$", "$B$"]', 'B',
   '$B = \frac{\mu_0 I}{2R}$. Doubling $I$ and halving $R$ multiplies $B$ by 4.'),

  -- Chemistry -------------------------------------------------------------
  ('chemistry', 11, 'Chemical bonding',
   'The hybridisation of each carbon atom in ethyne ($\mathrm{C_2H_2}$) is',
   '["$sp^3$", "$sp$", "$sp^2$", "$dsp^2$"]', 'B',
   'Each carbon forms one σ bond to H and a triple bond (one σ, two π) to the other carbon: two σ bonds means $sp$ hybridisation, giving a linear molecule.'),
  ('chemistry', 12, 'Ionic equilibrium',
   'The pH of a 0.001 M aqueous solution of HCl at 25 °C is',
   '["1", "2", "11", "3"]', 'D',
   'HCl is fully ionised, so $[\mathrm{H^+}] = 10^{-3}$ M and pH $= 3$.'),
  ('chemistry', 13, 'Mole concept',
   'The number of moles of carbon dioxide in 22 g of $\mathrm{CO_2}$ is',
   '["0.5", "0.25", "1", "2"]', 'A',
   'Molar mass of $\mathrm{CO_2}$ is 44 g/mol, so $n = 22/44 = 0.5$ mol.'),
  ('chemistry', 14, 'Nomenclature',
   'The IUPAC name of $\mathrm{(CH_3)_2CHCH_2OH}$ is',
   '["Butan-1-ol", "2-Methylpropan-2-ol", "2-Methylpropan-1-ol", "Butan-2-ol"]', 'C',
   'The longest chain containing the –OH carbon has three carbons, with a methyl group on C-2 and –OH on C-1.'),
  ('chemistry', 15, 'Molecular orbital theory',
   'The bond order of the oxygen molecule $\mathrm{O_2}$ is',
   '["1", "1.5", "2", "2.5"]', 'C',
   'Bond order $= \frac{N_b - N_a}{2} = \frac{10 - 6}{2} = 2$.'),
  ('chemistry', 16, 'Periodic properties',
   'Among B, C, N and O, the element with the highest first ionisation enthalpy is',
   '["N", "O", "C", "B"]', 'A',
   'Ionisation enthalpy rises across the period, but nitrogen''s half-filled $2p^3$ configuration is extra stable, so N is higher than O.'),
  ('chemistry', 17, 'VSEPR theory',
   'The shape of the $\mathrm{SF_4}$ molecule is',
   '["Tetrahedral", "Square planar", "Trigonal bipyramidal", "See-saw"]', 'D',
   'S has four bond pairs and one lone pair (five electron domains). The lone pair takes an equatorial position, giving a see-saw shape.'),
  ('chemistry', 18, 'Chemical kinetics',
   'The rate constant of a first-order reaction is $0.693\ \text{min}^{-1}$. Its half-life is',
   '["0.5 min", "1 min", "2 min", "0.693 min"]', 'B',
   'For a first-order reaction, $t_{1/2} = \frac{0.693}{k} = 1$ min.'),
  ('chemistry', 19, 'Redox reactions',
   'The oxidation state of chromium in $\mathrm{K_2Cr_2O_7}$ is',
   '["+3", "+6", "+4", "+7"]', 'B',
   '$2(+1) + 2x + 7(-2) = 0$ gives $x = +6$.'),
  ('chemistry', 20, 'Aldehydes and ketones',
   'Which of the following gives a silver mirror with Tollens'' reagent?',
   '["Propanone", "Ethanol", "Ethanal", "Ethanoic acid"]', 'C',
   'Tollens'' reagent is reduced to metallic silver by aldehydes. Ethanal is an aldehyde; propanone (a ketone), ethanol and ethanoic acid do not react.'),

  -- Mathematics -----------------------------------------------------------
  ('maths', 21, 'Limits',
   'The value of $\lim_{x \to 0} \frac{\sin 3x}{x}$ is',
   '["0", "1", "1/3", "3"]', 'D',
   '$\frac{\sin 3x}{x} = 3 \cdot \frac{\sin 3x}{3x} \to 3 \times 1 = 3$.'),
  ('maths', 22, 'Differentiation',
   'If $y = x^x$ for $x > 0$, then $\frac{dy}{dx}$ equals',
   '["$x \\cdot x^{x-1}$", "$x^x(1 + \\ln x)$", "$x^x \\ln x$", "$x^x(1 - \\ln x)$"]', 'B',
   'Take logs: $\ln y = x \ln x$. Differentiating, $\frac{1}{y}\frac{dy}{dx} = \ln x + 1$, so $\frac{dy}{dx} = x^x(1 + \ln x)$.'),
  ('maths', 23, 'Definite integrals',
   'The value of $\int_0^{\pi/2} \sin^2 x \, dx$ is',
   '["$\\pi/4$", "$\\pi/2$", "$\\pi$", "$1$"]', 'A',
   'Using $\sin^2 x = \frac{1 - \cos 2x}{2}$, the integral is $\frac{1}{2}\left[x - \frac{\sin 2x}{2}\right]_0^{\pi/2} = \frac{\pi}{4}$.'),
  ('maths', 24, 'Determinants',
   'If $A$ is a $3 \times 3$ matrix with $|A| = 3$, then $|2A|$ is',
   '["6", "12", "24", "54"]', 'C',
   'For an $n \times n$ matrix, $|kA| = k^n |A|$. Here $2^3 \times 3 = 24$.'),
  ('maths', 25, 'Permutations',
   'The number of distinct arrangements of the letters of the word LEVEL is',
   '["120", "30", "60", "20"]', 'B',
   'Five letters with L and E each repeated twice: $\frac{5!}{2!\,2!} = 30$.'),
  ('maths', 26, 'Straight lines',
   'The distance between the parallel lines $3x + 4y = 5$ and $3x + 4y = 15$ is',
   '["1", "10", "2", "3"]', 'C',
   'Distance $= \frac{|15 - 5|}{\sqrt{3^2 + 4^2}} = \frac{10}{5} = 2$.'),
  ('maths', 27, 'Sequences and series',
   'The sum of the infinite geometric series $1 + \frac{1}{3} + \frac{1}{9} + \cdots$ is',
   '["$4/3$", "$2$", "$3$", "$3/2$"]', 'D',
   '$S_\infty = \frac{a}{1 - r} = \frac{1}{1 - 1/3} = \frac{3}{2}$.'),
  ('maths', 28, 'Complex numbers',
   'If $z = 1 + i$, then $z^4$ equals',
   '["$-4$", "$4$", "$4i$", "$-4i$"]', 'A',
   '$z^2 = 1 + 2i + i^2 = 2i$, so $z^4 = (2i)^2 = -4$.'),
  ('maths', 29, 'Probability',
   'Two fair dice are thrown. The probability that the sum of the numbers shown is 7 is',
   '["$1/12$", "$1/6$", "$7/36$", "$5/36$"]', 'B',
   'Favourable outcomes: (1,6), (2,5), (3,4), (4,3), (5,2), (6,1), which is 6 of 36, so the probability is $1/6$.'),
  ('maths', 30, 'Conic sections',
   'The eccentricity of the ellipse $\frac{x^2}{25} + \frac{y^2}{16} = 1$ is',
   '["$4/5$", "$3/4$", "$3/5$", "$5/3$"]', 'C',
   '$a = 5$, $b = 4$, so $c = \sqrt{a^2 - b^2} = 3$ and $e = c/a = 3/5$.')
),
inserted as (
  insert into public.cbt_questions (paper_id, subject, position, topic, question_text, options)
  select paper.id, src.subject, src.position, src.topic, src.question_text, src.options::jsonb
  from paper cross join src
  returning id, position
)
insert into private.cbt_answer_keys (question_id, correct_option, solution)
select inserted.id, src.correct_option, src.solution
from inserted
join src on src.position = inserted.position;
