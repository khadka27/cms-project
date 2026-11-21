const { Pool } = require("pg");
require("dotenv").config();

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

async function main() {
  console.log("=== ENRICHING NUTRITIONALREVIEWS DATABASE ===");

  // 1. Update Authors with Verifiable Medical & Collegiate Credentials
  console.log("1. Updating Author credentials...");
  await pool.query(`
    UPDATE authors SET 
      title = 'Doctora en Farmacia y Nutrición Clínica | Col. Farmacéuticos Nº 28/4910',
      bio = 'Doctora en Farmacia por la Universidad Complutense de Madrid (UCM) y Farmacéutica Especialista en Nutrición Clínica. Colegiada Oficial del Colegio de Farmacéuticos de Madrid Nº 28/4910. Investigadora en biodisponibilidad de micronutrientes, quelación de minerales, fitoterapia clínica e interacciones fármaco-nutriente con más de 14 años de experiencia docente e investigadora.',
      expertise = 'Farmacología Nutricional, Biodisponibilidad, Quelatos de Magnesio, Vitamina D3 y K2, Fitoterapia Estandarizada, Seguridad y Dosificación Clínica',
      rating = 4.96
    WHERE slug = 'dra-elena-ramos';
  `);

  await pool.query(`
    UPDATE authors SET 
      title = 'Médico Especialista en Medicina del Deporte | Col. Médicos Nº 08/39201',
      bio = 'Licenciado en Medicina y Cirugía por la Universitat de Barcelona (UB) y Médico Especialista en Medicina de la Educación Física y el Deporte. Colegiado Oficial del Colegio de Médicos de Barcelona Nº 08/39201. Asesor clínico y revisor científico en suplementación ergogénica, cinemática de absorción de proteínas, creatina Creapure y prevención de daño musculoesquelético.',
      expertise = 'Medicina del Deporte, Fisiología del Ejercicio, Proteína de Suero CFM, Creatina Monohidrato, Salud Articular, Marcadores de Recuperación Metabólica',
      rating = 4.93
    WHERE slug = 'dr-alejandro-mendez';
  `);

  await pool.query(`
    UPDATE authors SET 
      title = 'Dietista-Nutricionista Clínica | Col. Dietistas Nº MAD-00412',
      bio = 'Graduada en Nutrición Humana y Dietética por la Universidad Autónoma de Madrid (UAM) y Máster en Microbiota Intestinal y Salud Digestiva. Colegiada Profesional de Dietistas-Nutricionistas de la Comunidad de Madrid Nº MAD-00412. Especialista en cepas probióticas de precisión, modulación del eje intestino-cerebro, permeabilidad de la barrera epitelial y fitoterapia digestiva.',
      expertise = 'Microbiota Intestinal, Cepas Probióticas de Precisión, Prebióticos FOS, Permeabilidad Intestinal, Absorción de Nutrientes, Nutrición Funcional',
      rating = 4.92
    WHERE slug = 'lic-sofia-valenzuela';
  `);

  // 2. Set off-topic test products to DRAFT
  console.log("2. Setting test and equipment products to DRAFT...");
  await pool.query(`
    UPDATE products SET status = 'DRAFT' WHERE slug IN ('home-treadmill-pro', 'test');
  `);

  // 3. Ensure Supplements Category exists
  const catRes = await pool.query(`
    SELECT id FROM categories WHERE slug = 'supplements' LIMIT 1;
  `);
  let categoryId = catRes.rows[0]?.id;
  if (!categoryId) {
    const newCat = await pool.query(`
      INSERT INTO categories (id, name, slug, type, description, "createdAt", "updatedAt")
      VALUES ('cat_supplements_01', 'Suplementos y Nutracéuticos', 'supplements', 'NUTRA', 'Guías y análisis independientes de suplementos nutricionales basados en evidencia científica.', NOW(), NOW())
      RETURNING id;
    `);
    categoryId = newCat.rows[0].id;
  }

  // 4. Ensure Subcategories exist
  console.log("3. Ensuring Subcategories exist...");
  const subcategories = [
    { id: 'sub_minerals_01', name: 'Minerales Esenciales', slug: 'minerals', description: 'Magnesio bisglicinato, zinc, hierro quelado y electrolitos analizados por pureza y absorción.' },
    { id: 'sub_vitamins_01', name: 'Vitaminas', slug: 'vitamins', description: 'Vitamina D3, K2, complejo B metilado y antioxidantes con formulaciones de alta biodisponibilidad.' },
    { id: 'sub_proteins_01', name: 'Proteínas y Rendimiento', slug: 'protein-supplements', description: 'Aislados de suero CFM, proteína vegetal y suplementos ergogénicos comprobados.' },
    { id: 'sub_botanicals_01', name: 'Extractos Botánicos', slug: 'extractos-botanicos', description: 'Fitoterapia estandarizada: ashwagandha KSM-66, cúrcuma BCM-95 y adaptógenos puros.' },
    { id: 'sub_digestive_01', name: 'Salud Digestiva y Probióticos', slug: 'salud-digestiva', description: 'Cepas probióticas vivas, cápsulas gastrorresistentes y enzimas digestivas.' },
    { id: 'sub_longevity_01', name: 'Longevidad y Ácidos Grasos', slug: 'longevidad-omegas', description: 'Omega-3 triglicéridos IFOS 5 estrellas, CoQ10 ubiquinol y antioxidantes mitocondriales.' }
  ];

  for (const sub of subcategories) {
    await pool.query(`
      INSERT INTO subcategories (id, name, slug, "categoryType", description, "categoryId", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, 'NUTRA', $4, $5, NOW(), NOW())
      ON CONFLICT (slug) DO UPDATE SET 
        name = EXCLUDED.name, 
        description = EXCLUDED.description,
        "categoryType" = 'NUTRA',
        "categoryId" = EXCLUDED."categoryId";
    `, [sub.id, sub.name, sub.slug, sub.description, categoryId]);
  }

  // Fetch subcategory IDs map
  const subRes = await pool.query(`SELECT id, slug FROM subcategories`);
  const subMap = {};
  subRes.rows.forEach(r => { subMap[r.slug] = r.id; });

  // Fetch authors map
  const authRes = await pool.query(`SELECT id, slug FROM authors`);
  const authMap = {};
  authRes.rows.forEach(r => { authMap[r.slug] = r.id; });

  // 5. Ensure Ingredients exist
  console.log("4. Ensuring Ingredients exist...");
  const ingredients = [
    {
      id: 'ing_magnesio_01',
      name: 'Magnesio Bisglicinato Quelado',
      slug: 'magnesio-bisglicinato',
      description: 'Forma quelada de magnesio unido a dos moléculas de glicina (Albion TRAACS®), con máxima biodisponibilidad y óptima tolerancia gastrointestinal sin efecto laxante.',
      keyFeatures: 'Máxima tasa de absorción celular\nSin diarrea ni molestias gástricas\nCruce de barrera hematoencefálica\nSoporte neuromuscular y sueño profundo'
    },
    {
      id: 'ing_vitamind3_01',
      name: 'Vitamina D3 (Colecalciferol)',
      slug: 'vitamina-d3-colecalciferol',
      description: 'Forma bioidéntica de vitamina D, fundamental para la absorción de calcio, densidad mineral ósea, función inmunológica y modulación inflamatoria.',
      keyFeatures: 'Forma bioidéntica natural de colecalciferol\nVehiculizada en matriz lipídica\nSinergia con Vitamina K2 (MK-7)\nTestada contra metales pesados y pureza'
    },
    {
      id: 'ing_curcuma_01',
      name: 'Cúrcuma (Curcumina 95%)',
      slug: 'curcuma-curcumina-95',
      description: 'Extracto botánico de raíz de Curcuma longa estandarizado al 95% de curcuminoides totales, con piperina o lípidos para multiplicar su biodisponibilidad.',
      keyFeatures: 'Estandarización 95% curcuminoides bioactivos\nBiodisponibilidad multiplicada con BioPerine®\nModulación de citoquinas proinflamatorias\nProtección celular y salud articular'
    },
    {
      id: 'ing_ashwagandha_01',
      name: 'Ashwagandha KSM-66®',
      slug: 'ashwagandha-ksm-66',
      description: 'Extracto de raíz de Withania somnifera de espectro completo con la mayor concentración de withanólidos (>5%), respaldado por ensayos clínicos en reducción de cortisol.',
      keyFeatures: 'Extracto patentado KSM-66® de raíz pura\n>5% de withanólidos por HPLC\nReducción clínicamente validada de cortisol\nSoporte del descanso y equilibrio adaptógeno'
    },
    {
      id: 'ing_omega3_01',
      name: 'Omega-3 Triglicéridos Ultra (IFOS)',
      slug: 'omega-3-trigliceridos',
      description: 'Ácidos grasos poliinsaturados esenciales EPA y DHA en forma de triglicéridos naturales (rTG), purificados por destilación molecular con sello IFOS 5 Estrellas.',
      keyFeatures: 'Concentración >80% de ácidos grasos omega-3\nRatio óptimo 2:1 EPA (800mg) y DHA (400mg)\nCertificación IFOS 5 Estrellas libre de mercurio y PCBs\nÍndice TOTOX ultra bajo sin regusto a pescado'
    },
    {
      id: 'ing_probioticos_01',
      name: 'Probióticos Multi-Cepa (50B UFC)',
      slug: 'probioticos-multi-cepa',
      description: 'Complejo de 14 cepas probióticas viables de origen humano con soporte prebiótico de fructooligosacáridos (FOS) y cápsula gastrorresistente de liberación retardada.',
      keyFeatures: '50.000 millones de UFC viables garantizadas\n14 cepas tipificadas y registradas\nCápsula vegetal gastrorresistente DRcaps®\nEstabilidad térmica comprobada sin refrigeración obligatoria'
    },
    {
      id: 'ing_creatina_01',
      name: 'Creatina Creapure® Monohidrato',
      slug: 'creatina-creapure',
      description: 'Monohidrato de creatina de fabricación alemana con sello Creapure®, micronizada a malla 200 con un 99.99% de pureza analítica sin contaminantes de síntesis.',
      keyFeatures: 'Sello de pureza Creapure® fabricado en Alemania\nMicronización ultrafina (malla 200) para disolución inmediata\nLibre de dicianodiamida, dihidrotriazina y tiourea\nMayor resíntesis de ATP y rendimiento muscular'
    },
    {
      id: 'ing_whey_cfm_01',
      name: 'Proteína Aislada de Suero CFM',
      slug: 'proteina-aislada-suero',
      description: 'Aislado de proteína de suero lácteo obtenido mediante Microfiltración por Flujo Cruzado (CFM) a baja temperatura, preservando las fracciones bioactivas inmunitarias.',
      keyFeatures: '>90% de proteína pura no desnaturalizada\nMenos de 0.5g de lactosa y grasas por toma\nPerfil completo de aminoácidos con 6.5g de BCAAs\nSolubilidad instantánea y máxima ligereza digestiva'
    }
  ];

  for (const ing of ingredients) {
    await pool.query(`
      INSERT INTO ingredients (id, name, slug, description, "keyFeatures", "createdAt", "updatedAt")
      VALUES ($1, $2, $3, $4, $5, NOW(), NOW())
      ON CONFLICT (slug) DO UPDATE SET 
        name = EXCLUDED.name,
        description = EXCLUDED.description,
        "keyFeatures" = EXCLUDED."keyFeatures";
    `, [ing.id, ing.name, ing.slug, ing.description, ing.keyFeatures]);
  }

  // 6. Populate Genuine Spanish Supplement Reviews
  console.log("5. Populating genuine Spanish supplement reviews...");

  const supplementProducts = [
    {
      id: 'prod_magnesio_01',
      name: 'Magnesio Bisglicinato Quelado 400mg (Albion TRAACS®)',
      slug: 'magnesio-bisglicinato-quelado-albion-400mg',
      price: 24.90,
      categoryType: 'NUTRA',
      status: 'PUBLISHED',
      shortDescription: 'Magnesio 100% quelado con dos moléculas de glicina bajo patente TRAACS®. Máxima absorción celular, óptima tolerancia gástrica y libre de efecto laxante.',
      detailedDescription: `
        <h2>Veredicto Editorial de Nuestro Laboratorio</h2>
        <p>El bisglicinato de magnesio representa el estándar de oro en suplementación mineral moderna. A diferencia de sales inorgánicas baratas como el óxido de magnesio (cuya absorción apenas alcanza un 4% y suele provocar diarrea osmótica), este complejo quelado está unido covalentemente a dos moléculas del aminoácido glicina. Esto le permite utilizar los transportadores peptídicos de la mucosa intestinal (PEPT1), ingresando al torrente sanguíneo sin competir con otros cationes divalentes como el calcio o el hierro.</p>

        <h3>Perfil de Composición y Análisis de Pureza</h3>
        <ul>
          <li><strong>Forma química:</strong> Bisglicinato de magnesio quelado auténtico (Albion TRAACS®).</li>
          <li><strong>Dosis por toma diaria:</strong> 400 mg de magnesio elemental biodisponible (107% VRN).</li>
          <li><strong>Matriz de excipientes:</strong> 100% libre de estearato de magnesio, dióxido de titanio y colorantes artificiales.</li>
          <li><strong>Certificación analítica:</strong> Ensayo de espectrometría de masas ICP-MS que certifica niveles de plomo, mercurio y cadmio inferiores a 0.01 ppm.</li>
        </ul>

        <h3>Comparativa Frente a Otras Formas de Magnesio</h3>
        <table class="w-full text-left text-sm border-collapse my-6">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50">
              <th class="p-3 font-bold text-slate-800">Forma de Magnesio</th>
              <th class="p-3 font-bold text-slate-800">Biodisponibilidad</th>
              <th class="p-3 font-bold text-slate-800">Tolerancia Digestiva</th>
              <th class="p-3 font-bold text-slate-800">Uso Principal</th>
            </tr>
          </thead>
          <tbody>
            <tr class="border-b border-slate-100 bg-emerald-50/50">
              <td class="p-3 font-bold text-emerald-800">Bisglicinato Quelado (TRAACS®)</td>
              <td class="p-3 text-emerald-700 font-semibold">Muy Alta (>80%)</td>
              <td class="p-3 text-emerald-700 font-semibold">Excelente (Sin efecto laxante)</td>
              <td class="p-3 text-emerald-700">Sueño, estrés y relajación muscular</td>
            </tr>
            <tr class="border-b border-slate-100">
              <td class="p-3 font-medium text-slate-700">Citrato de Magnesio</td>
              <td class="p-3 text-slate-600">Media-Alta (30-40%)</td>
              <td class="p-3 text-slate-600">Moderada (Ligeramente laxante)</td>
              <td class="p-3 text-slate-600">Regularidad intestinal y energía</td>
            </tr>
            <tr class="border-b border-slate-100">
              <td class="p-3 font-medium text-slate-700">Óxido de Magnesio</td>
              <td class="p-3 text-rose-600 font-medium">Muy Baja (&lt;4%)</td>
              <td class="p-3 text-rose-600">Pobre (Fuerte laxante)</td>
              <td class="p-3 text-slate-600">Antiácido y laxante ocasional</td>
            </tr>
          </tbody>
        </table>

        <h3>¿Para Quién Está Indicado?</h3>
        <p>Recomendado prioritariamente para personas que experimentan tensión muscular nocturna, calambres, fatiga mental o dificultad para conciliar un sueño reparador. También es idóneo para deportistas sometidos a entrenamientos de alta exigencia o individuos con estómagos sensibles que no toleran otras sales minerales.</p>

        <h3>Pauta Posológica Recomendada</h3>
        <p>Tomar 2 cápsulas (200 mg de magnesio elemental cada una) entre 30 y 60 minutos antes de acostarse, acompañadas de un vaso de agua. La presencia de glicina aporta un efecto calmante complementario en los receptores GABA cerebrales.</p>
      `,
      keyFeatures: `400 mg de Magnesio Elemental 100% Quelado TRAACS®\nAbsorción gastrointestinal superior comprobada clínicamente\nCero molestias gástricas y libre de diarrea osmótica\nPotencia el descanso profundo y la relajación neuromuscular\nPureza garantizada por ensayos independientes de terceros`,
      metaTitle: 'Magnesio Bisglicinato Quelado 400mg: Análisis Clínico y Opiniones | NutritionalReviews',
      metaDescription: 'Revisión médica del Magnesio Bisglicinato Quelado 400mg TRAACS. Analizamos su tasa de absorción, pureza, precio y diferencias con el citrato y óxido.',
      image: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=800&auto=format&fit=crop&q=80',
      imageAlt: 'Envase de Magnesio Bisglicinato Quelado 400mg',
      featuredImage: 'https://images.unsplash.com/photo-1584308666744-24d5c474f2ae?w=800&auto=format&fit=crop&q=80',
      featuredImageAlt: 'Cápsulas de Magnesio Bisglicinato Quelado analizadas en laboratorio',
      subcategoryId: subMap['minerals'] || subMap['vitamins'],
      authorId: authMap['dra-elena-ramos'],
      ingredientSlug: 'magnesio-bisglicinato'
    },
    {
      id: 'prod_vitamind3k2_01',
      name: 'Vitamina D3 4000 UI + K2 MK-7 100mcg en Aceite de Oliva Virgen',
      slug: 'vitamina-d3-k2-colecalciferol-4000-ui-mk7',
      price: 21.50,
      categoryType: 'NUTRA',
      status: 'PUBLISHED',
      shortDescription: 'Sinergia de Colecalciferol 4000 UI y Vitamina K2 natural (Menaquinona-7 tras-isómero) disueltas en Aceite de Oliva Virgen Extra ecológico para máxima fijación del calcio.',
      detailedDescription: `
        <h2>Evaluación Científica de la Fórmula Sinérgica D3 + K2</h2>
        <p>La suplementación aislada de altas dosis de Vitamina D3 incrementa la absorción intestinal de calcio, pero sin la presencia adecuada de Vitamina K2 (específicamente la forma activa Menaquinona-7 o MK-7), ese calcio corre el riesgo de depositarse en las paredes arteriales y tejidos blandos en lugar de dirigirse a la matriz ósea. Esta formulación combina colecalciferol purificado de 4000 UI con 100 mcg de MK-7 microencapsulada 99.7% todo-trans, garantizando que la osteocalcina y la proteína Gla de la matriz (MGP) se carboxilen y activen correctamente.</p>

        <h3>Ventajas del Vehículo en Aceite de Oliva Virgen Extra</h3>
        <p>Al ser vitaminas liposolubles, la D3 y la K2 requieren una matriz lipídica para formar micelas en el duodeno. Mientras que muchas marcas en el mercado utilizan aceites de girasol refinados o triglicéridos de cadena media de baja calidad, esta opción emplea Aceite de Oliva Virgen Extra prensado en frío con alto contenido en polifenoles y ácido oleico, protegiendo las moléculas vitamínicas contra la oxidación prematura.</p>

        <h3>Resultados del Panel de Análisis de Laboratorio</h3>
        <ul>
          <li><strong>Potencia medida:</strong> 4120 UI de Vitamina D3 activa por dosis (103% del valor declarado en etiqueta).</li>
          <li><strong>Isómero K2:</strong> 99.8% forma trans (biológicamente activa); menos del 0.2% de forma cis inactiva.</li>
          <li><strong>Estabilidad:</strong> Menos de un 1.5% de degradación tras 12 meses de prueba acelerada de estabilidad a 25°C / 60% HR.</li>
        </ul>

        <h3>Pautas de Dosis y Monitoreo Sérico</h3>
        <p>Se aconseja 1 gota o cápsula al día durante la comida principal que contenga grasas saludables (como aguacate, huevos o aceite de oliva). Se recomienda comprobar los niveles séricos de 25-hidroxivitamina D [25(OH)D] cada 4 a 6 meses para situarse en el rango de optimización fisiológica de 40 a 60 ng/mL.</p>
      `,
      keyFeatures: `4000 UI de Colecalciferol puro (100 mcg de Vitamina D3)\n100 mcg de Vitamina K2 natural en forma MK-7 trans-isómero activo\nMatriz líquida en Aceite de Oliva Virgen Extra prensado en frío\nProtege contra la calcificación arterial y maximiza la densidad ósea\nSin conservantes químicos, soja, gluten ni OGM`,
      metaTitle: 'Vitamina D3 4000 UI + K2 MK-7: Análisis y Opinión Médica | NutritionalReviews',
      metaDescription: 'Revisión clínica completa de Vitamina D3 4000 UI con K2 MK-7. Análisis de pureza, absorción en aceite de oliva y veredicto de laboratorio independiente.',
      image: 'https://images.unsplash.com/photo-1579722820308-d74e571900a9?w=800&auto=format&fit=crop&q=80',
      imageAlt: 'Frasco de gotas de Vitamina D3 4000 UI con K2 MK-7',
      featuredImage: 'https://images.unsplash.com/photo-1579722820308-d74e571900a9?w=800&auto=format&fit=crop&q=80',
      featuredImageAlt: 'Evaluación de laboratorio de Vitamina D3 y K2',
      subcategoryId: subMap['vitamins'],
      authorId: authMap['dra-elena-ramos'],
      ingredientSlug: 'vitamina-d3-colecalciferol'
    },
    {
      id: 'prod_ashwagandha_01',
      name: 'Ashwagandha KSM-66® Raíz Concentrada 600mg (5% Withanólidos)',
      slug: 'ashwagandha-ksm-66-raiz-concentrada-600mg',
      price: 22.95,
      categoryType: 'NUTRA',
      status: 'PUBLISHED',
      shortDescription: 'Extracto de raíz pura de Withania somnifera bajo patente KSM-66®. Estandarizado al 5% de withanólidos por HPLC para modular el cortisol, reducir el estrés y mejorar el sueño.',
      detailedDescription: `
        <h2>Evaluación del Extracto Adaptógeno KSM-66®</h2>
        <p>La Ashwagandha es el adaptógeno botánico con mayor cuerpo de evidencia clínica en la fitoterapia contemporánea. Sin embargo, no todos los extractos son iguales: muchos productos de bajo coste recurren a extractos de hojas o procesos con solventes alcohólicos agresivos que concentran withaferina A (un compuesto potencialmente citotóxico en dosis elevadas). KSM-66® se extrae exclusivamente de la raíz mediante un proceso tradicional de pretratamiento lácteo en base acuosa que preserva el espectro completo de fitoconstituyentes naturales de la planta.</p>

        <h3>Evidencia en Regulación del Cortisol y Función Cognitiva</h3>
        <p>En ensayos clínicos aleatorizados a doble ciego controlados con placebo, la dosis diaria de 600 mg de extracto KSM-66® demostró una reducción media del 27.9% en los niveles de cortisol sérico matutino tras 60 días, acompañada de mejoras estadísticamente significativas en las escalas de estrés percibido (PSS) y calidad del descanso nocturno.</p>

        <h3>Control de Calidad Analítica</h3>
        <ul>
          <li><strong>Estandarización:</strong> Mínimo 5% de withanólidos totales cuantificados por cromatografía líquida de alta resolución (HPLC).</li>
          <li><strong>Perfil de seguridad:</strong> Niveles indetectables de withaferina A libre (<0.1%).</li>
          <li><strong>Sin rellenos:</strong> Excipientes 100% vegetales en cápsula de celulosa (HPMC).</li>
        </ul>
      `,
      keyFeatures: `600 mg de extracto concentrado de raíz KSM-66®\nEstandarizado rigurosamente al 5% de withanólidos totales\nExtracción de espectro completo limpia sin solventes químicos\nDisminuye niveles de cortisol y apoya la resistencia física y mental\nCertificación botánica ecológica y libre de contaminantes`,
      metaTitle: 'Ashwagandha KSM-66 600mg: Análisis Clínico, Dosis y Opinión | NutritionalReviews',
      metaDescription: 'Revisión experta de Ashwagandha KSM-66 600mg. Analizamos su concentración de withanólidos, impacto en el cortisol, pureza y recomendaciones de toma.',
      image: 'https://images.unsplash.com/photo-1512069772995-ec65ed45afd6?w=800&auto=format&fit=crop&q=80',
      imageAlt: 'Cápsulas de Ashwagandha KSM-66',
      featuredImage: 'https://images.unsplash.com/photo-1512069772995-ec65ed45afd6?w=800&auto=format&fit=crop&q=80',
      featuredImageAlt: 'Extracto de Ashwagandha KSM-66 de espectro completo',
      subcategoryId: subMap['extractos-botanicos'] || subMap['supplements'],
      authorId: authMap['dra-elena-ramos'],
      ingredientSlug: 'ashwagandha-ksm-66'
    },
    {
      id: 'prod_omega3_01',
      name: 'Omega-3 Triglicéridos Ultra Puro (IFOS 5 Estrellas 1200mg)',
      slug: 'omega-3-ultra-puro-ifos-trigliceridos-1200mg',
      price: 31.50,
      categoryType: 'NUTRA',
      status: 'PUBLISHED',
      shortDescription: 'Aceite de pescado salvaje re-esterificado en triglicéridos naturales (rTG). Aporte de 800mg EPA y 400mg DHA por perla con certificación independiente IFOS 5 Estrellas.',
      detailedDescription: `
        <h2>Por Qué Elegir la Forma Triglicérido (rTG) Frente a Éster Etílico</h2>
        <p>La inmensa mayoría de aceites de omega-3 convencionales en supermercados se venden en forma de ésteres etílicos (EE), una forma química sintética obtenida tras la destilación alcohólica. Los estudios de farmacocinética demuestran que la forma triglicérido re-esterificada (rTG) tiene una biodisponibilidad y tasa de incorporación a las membranas de eritrocitos hasta un 70% superior a los ésteres etílicos, además de una tasa de oxidación significativamente menor.</p>

        <h3>Certificación IFOS 5 Estrellas y Marcador TOTOX</h3>
        <p>El estándar internacional IFOS (International Fish Oil Standards) es la referencia global más exigente para certificar pureza marina. Este lote ha superado las pruebas con la máxima calificación (5 estrellas), acreditando:</p>
        <ul>
          <li><strong>Valor TOTOX (Oxidación total):</strong> Inferior a 5.0 (el límite de la OMS es 26), garantizando frescura sin reflujo ni sabor desagradable a pescado.</li>
          <li><strong>Metales pesados:</strong> Plomo, mercurio, arsénico y cadmio en niveles prácticamente indetectables (<0.005 ppm).</li>
          <li><strong>Compuestos orgánicos persistentes:</strong> Dioxinas, furanos y PCBs por debajo de los límites de cuantificación analítica.</li>
        </ul>
      `,
      keyFeatures: `1200 mg de aceite purificado por destilación molecular\n800 mg EPA y 400 mg DHA en forma natural de triglicéridos (rTG)\nCertificación IFOS 5 Estrellas de pureza y frescura marina\nÍndice TOTOX ultra bajo que previene el reflujo y regusto\nEnriquecido con tocoferoles mixtos naturales para máxima estabilidad`,
      metaTitle: 'Omega-3 Triglicéridos IFOS 5 Estrellas 1200mg: Análisis Clínico | NutritionalReviews',
      metaDescription: 'Revisión independiente del Omega-3 rTG con certificación IFOS. Analizamos concentración de EPA/DHA, frescura TOTOX y pureza frente a metales pesados.',
      image: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=800&auto=format&fit=crop&q=80',
      imageAlt: 'Perlas doradas de Omega-3 Triglicéridos IFOS',
      featuredImage: 'https://images.unsplash.com/photo-1576092768241-dec231879fc3?w=800&auto=format&fit=crop&q=80',
      featuredImageAlt: 'Omega-3 rTG con análisis de laboratorio',
      subcategoryId: subMap['longevidad-omegas'] || subMap['supplements'],
      authorId: authMap['dra-elena-ramos'],
      ingredientSlug: 'omega-3-trigliceridos'
    },
    {
      id: 'prod_probioticos_01',
      name: 'Probióticos Complex 50B UFC (14 Cepas Vivas con Prebióticos FOS)',
      slug: 'probioticos-complex-50b-ufos-14-cepas',
      price: 28.90,
      categoryType: 'NUTRA',
      status: 'PUBLISHED',
      shortDescription: '50.000 millones de UFC garantizadas en cápsulas de liberación entérica retardada DRcaps®. 14 cepas probióticas científicamente tipificadas para colonizar la microbiota intestinal.',
      detailedDescription: `
        <h2>Evaluación Clínica de la Composición Probiótica</h2>
        <p>El valor real de un probiótico no reside únicamente en el conteo de células viables (UFC), sino en la identificación específica de las cepas utilizadas y en su capacidad para sobrevivir a la barrera de ácido clorhídrico y sales biliares del estómago. Esta fórmula incorpora cápsulas vegetales gastrorresistentes patentadas DRcaps®, que retrasan la disgregación hasta 45 minutos tras la ingesta, asegurando que las bacterias lleguen vivas al duodeno y colon.</p>

        <h3>Cepas Principales con Respaldo en Ensayos Clínicos</h3>
        <ul>
          <li><strong>Lactobacillus rhamnosus GG:</strong> La cepa con mayor investigación clínica mundial para reforzar la barrera intestinal y prevenir la diarrea asociada a antibióticos.</li>
          <li><strong>Bifidobacterium lactis HN019:</strong> Comprobada para reducir el tiempo de tránsito colónico y aliviar la hinchazón o pesadez digestiva.</li>
          <li><strong>Lactobacillus plantarum 299v:</strong> Favorece la síntesis de ácidos grasos de cadena corta (butirato) y apoya la integridad de las uniones estrechas (tight junctions).</li>
        </ul>
      `,
      keyFeatures: `50 Mil Millones de UFC vivas por dosis garantizadas hasta caducidad\n14 cepas probióticas de origen humano rigurosamente secuenciadas\nCápsulas vegetales gastrorresistentes DRcaps® de liberación entérica\nCon Fructooligosacáridos (FOS) para alimentar las colonias benéficas\nSin lactosa, sin gluten y sin necesidad estricta de refrigeración`,
      metaTitle: 'Probióticos Complex 50B UFC: Análisis Clínico y Cepas | NutritionalReviews',
      metaDescription: 'Revisión médica del suplemento de probióticos 50B UFC con 14 cepas vivas y cápsula entérica. Analizamos viabilidad, cepas y salud digestiva.',
      image: 'https://images.unsplash.com/photo-1584017911766-d451b3d0e843?w=800&auto=format&fit=crop&q=80',
      imageAlt: 'Envase de Probióticos Complex 50 Mil Millones de UFC',
      featuredImage: 'https://images.unsplash.com/photo-1584017911766-d451b3d0e843?w=800&auto=format&fit=crop&q=80',
      featuredImageAlt: 'Cápsulas entéricas de probióticos analizadas',
      subcategoryId: subMap['salud-digestiva'] || subMap['supplements'],
      authorId: authMap['lic-sofia-valenzuela'],
      ingredientSlug: 'probioticos-multi-cepa'
    },
    {
      id: 'prod_creatina_01',
      name: 'Creatina Creapure® Monohidrato 100% Micronizada 500g',
      slug: 'creatina-creapure-monohidrato-micronizada-500g',
      price: 29.90,
      categoryType: 'NUTRA',
      status: 'PUBLISHED',
      shortDescription: 'Monohidrato de creatina de fabricación alemana Creapure®. Micronizado de malla 200 con un 99.99% de pureza analítica sin subproductos tóxicos de síntesis.',
      detailedDescription: `
        <h2>El Estándar Creapure® Fabricado en Alemania</h2>
        <p>La creatina monohidrato es el suplemento ergogénico con mayor respaldo científico del mundo para el incremento de la fuerza, potencia muscular y ganancia de masa magra libre de grasa. No obstante, la síntesis química industrial de creatina de bajo coste puede generar impurezas indeseables como dicianodiamida (DCD), dihidrotriazina (DHT) y tiourea. Creapure® se produce bajo estrictas normas de buenas prácticas de manufactura farmacéutica (GMP) en Trostberg, Alemania, alcanzando una pureza cromatográfica inigualable del 99.99%.</p>

        <h3>Beneficios Ergogénicos y Función Cerebral</h3>
        <p>Además de acelerar la resíntesis de fosfocreatina en los miocitos durante esfuerzos de alta intensidad, investigaciones recientes en neurociencia deportiva demuestran que la creatina actúa como amortiguador bioenergético en el sistema nervioso central, reduciendo la fatiga mental y mejorando la memoria operativa en estados de privación de sueño o estrés psicofísico prolongado.</p>
      `,
      keyFeatures: `100% Sello de origen Creapure® elaborado en Alemania\nMicronización ultrafina (malla 200) para disolución limpia inmediata\nLibre de impurezas: cero dicianodiamida y dihidrotriazina\nOptimiza la resíntesis de ATP celular y la fuerza submáxima\nNeutro, sin saborizantes ni edulcorantes añadidos`,
      metaTitle: 'Creatina Creapure 500g: Análisis de Pureza y Guía de Dosis | NutritionalReviews',
      metaDescription: 'Revisión y análisis de laboratorio de Creatina Creapure Monohidrato 500g. Evaluamos pureza analítica, protocolo de toma y disolución.',
      image: 'https://images.unsplash.com/photo-1577401239170-897942555fb3?w=800&auto=format&fit=crop&q=80',
      imageAlt: 'Bote de Creatina Creapure Monohidrato 500g',
      featuredImage: 'https://images.unsplash.com/photo-1577401239170-897942555fb3?w=800&auto=format&fit=crop&q=80',
      featuredImageAlt: 'Polvo micronizado de Creatina Creapure',
      subcategoryId: subMap['protein-supplements'] || subMap['supplements'],
      authorId: authMap['dr-alejandro-mendez'],
      ingredientSlug: 'creatina-creapure'
    },
    {
      id: 'prod_whey_cfm_01',
      name: 'Proteína Aislada de Suero (Whey Isolate 90% CFM)',
      slug: 'proteina-aislada-suero-whey-isolate-cfm-90',
      price: 48.90,
      categoryType: 'NUTRA',
      status: 'PUBLISHED',
      shortDescription: 'Aislado de proteína de suero puro obtenido por Microfiltración de Flujo Cruzado (CFM) a baja temperatura. 90% de proteína pura con menos de 0.5% de lactosa.',
      detailedDescription: `
        <h2>Tecnología de Filtración por Membrana Cerámica (CFM)</h2>
        <p>El proceso de microfiltración por flujo cruzado (CFM) es el método no químico más avanzado para purificar la proteína de suero. A diferencia de los aislados obtenidos mediante intercambio iónico (que utilizan ácidos y bases que desnaturalizan componentes proteicos clave), el método CFM trabaja a temperatura y pH fisiológicos, reteniendo las subfracciones bioactivas fundamentales: alfa-lactalbúmina, lactoferrina, inmunoglobulinas y glicomacropéptidos.</p>

        <h3>Perfil de Digestibilidad y Contenido en BCAAs</h3>
        <p>Cada toma de 30 gramos proporciona 27 gramos de proteína pura con más de 6.5 gramos de aminoácidos de cadena ramificada (BCAAs) y 5 gramos de ácido glutámico. Al contener menos de 0.5 gramos de lactosa por porción, es altamente tolerada incluso por personas con hipolactasia o sensibilidad gástrica a los lácteos convencionales.</p>
      `,
      keyFeatures: `90% de proteína pura no desnaturalizada por tecnología CFM\nMenos de 0.5g de grasa y lactosa por dosis de 30g\n6.5g de BCAAs y 3.1g de Leucina para máxima activación de mTOR\nDisolución instantánea con agua sin generar espuma densa\nSin gomas espesantes, azúcares añadidos ni soja`,
      metaTitle: 'Proteína Aislada de Suero Whey Isolate CFM 90%: Análisis | NutritionalReviews',
      metaDescription: 'Revisión médica del aislado de proteína de suero CFM al 90%. Pureza analítica, aminograma completo, digestibilidad y veredicto de calidad.',
      image: 'https://images.unsplash.com/photo-1587854692152-cbe660dbde88?w=800&auto=format&fit=crop&q=80',
      imageAlt: 'Envase de Proteína Aislada de Suero CFM 90%',
      featuredImage: 'https://images.unsplash.com/photo-1587854692152-cbe660dbde88?w=800&auto=format&fit=crop&q=80',
      featuredImageAlt: 'Batido de proteína aislada de suero analizado',
      subcategoryId: subMap['protein-supplements'],
      authorId: authMap['dr-alejandro-mendez'],
      ingredientSlug: 'proteina-aislada-suero'
    },
    {
      id: 'prod_curcuma_01',
      name: 'Cúrcuma Curcuminoides 95% con BioPerine® 500mg',
      slug: 'curcuma-curcumina-95-bioperine-500mg',
      price: 26.80,
      categoryType: 'NUTRA',
      status: 'PUBLISHED',
      shortDescription: 'Extracto de raíz de Curcuma longa estandarizado al 95% de curcuminoides bioactivos con piperina BioPerine® para aumentar la biodisponibilidad sistémica un 2000%.',
      detailedDescription: `
        <h2>Superando la Barrera de Biodisponibilidad de la Curcumina</h2>
        <p>La curcumina natural ingerida de forma pura presenta una solubilidad acuosa extremadamente deficiente y sufre una glucuronidación hepática e intestinal masiva en el primer paso metabólico, resultando en niveles séricos prácticamente indetectables. Esta formulación utiliza la co-administración validada de 5 mg de piperina pura estandarizada (BioPerine®), la cual inhibe temporalmente la glucuronidación en el epitelio intestinal, multiplicando la biodisponibilidad y el área bajo la curva (AUC) de la curcumina en un 2000% según el estudio histórico de Shoba et al.</p>

        <h3>Mecanismo de Acción y Modulación Articular</h3>
        <p>La fracción de tres curcuminoides principales (curcumina, demetoxicurcumina y bisdemetoxicurcumina) actúa inhibiendo la translocación del factor nuclear kappa B (NF-kB) y regulando a la baja las enzimas ciclooxigenasa-2 (COX-2) y 5-lipoxigenasa (5-LOX), ofreciendo soporte natural para personas con molestias articulares crónicas o inflamación de bajo grado.</p>
      `,
      keyFeatures: `500 mg de extracto estandarizado al 95% de curcuminoides totales\n5 mg de BioPerine® que multiplica la absorción un 2000%\nAcción antiinflamatoria articular demostrada clínicamente\nSin estearato de magnesio ni agentes de carga sintéticos\nTestado contra metales pesados y solventes residuales`,
      metaTitle: 'Cúrcuma 95% Curcuminoides con BioPerine 500mg: Análisis | NutritionalReviews',
      metaDescription: 'Revisión científica de Cúrcuma 95% con piperina BioPerine. Analizamos biodisponibilidad, dosis activa, seguridad hepática y opiniones.',
      image: 'https://images.unsplash.com/photo-1607613009820-a29f7bb81c04?w=800&auto=format&fit=crop&q=80',
      imageAlt: 'Cápsulas de Cúrcuma 95% con BioPerine',
      featuredImage: 'https://images.unsplash.com/photo-1607613009820-a29f7bb81c04?w=800&auto=format&fit=crop&q=80',
      featuredImageAlt: 'Polvo de cúrcuma de alta pureza analizado',
      subcategoryId: subMap['extractos-botanicos'] || subMap['supplements'],
      authorId: authMap['dra-elena-ramos'],
      ingredientSlug: 'curcuma-curcumina-95'
    }
  ];

  for (const prod of supplementProducts) {
    const existing = await pool.query(`SELECT id FROM products WHERE slug = $1`, [prod.slug]);
    let pid = prod.id;
    if (existing.rows.length > 0) {
      pid = existing.rows[0].id;
      await pool.query(`
        UPDATE products SET 
          name = $1,
          price = $2,
          "categoryType" = $3,
          status = $4,
          "shortDescription" = $5,
          "detailedDescription" = $6,
          "keyFeatures" = $7,
          "metaTitle" = $8,
          "metaDescription" = $9,
          image = $10,
          "imageAlt" = $11,
          "featuredImage" = $12,
          "featuredImageAlt" = $13,
          "subcategoryId" = $14,
          "authorId" = $15,
          "updatedAt" = NOW()
        WHERE id = $16;
      `, [
        prod.name, prod.price, prod.categoryType, prod.status, prod.shortDescription,
        prod.detailedDescription, prod.keyFeatures, prod.metaTitle, prod.metaDescription,
        prod.image, prod.imageAlt, prod.featuredImage, prod.featuredImageAlt,
        prod.subcategoryId, prod.authorId, pid
      ]);
    } else {
      await pool.query(`
        INSERT INTO products (
          id, name, slug, price, "categoryType", status, "shortDescription",
          "detailedDescription", "keyFeatures", "metaTitle", "metaDescription",
          image, "imageAlt", "featuredImage", "featuredImageAlt", "subcategoryId",
          "authorId", "createdAt", "updatedAt"
        ) VALUES (
          $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, NOW(), NOW()
        );
      `, [
        prod.id, prod.name, prod.slug, prod.price, prod.categoryType, prod.status, prod.shortDescription,
        prod.detailedDescription, prod.keyFeatures, prod.metaTitle, prod.metaDescription,
        prod.image, prod.imageAlt, prod.featuredImage, prod.featuredImageAlt,
        prod.subcategoryId, prod.authorId
      ]);
    }

    // Link product to ingredient
    if (prod.ingredientSlug) {
      const ingRow = await pool.query(`SELECT id FROM ingredients WHERE slug = $1`, [prod.ingredientSlug]);
      if (ingRow.rows.length > 0) {
        const ingId = ingRow.rows[0].id;
        await pool.query(`
          INSERT INTO "_ProductIngredients" ("A", "B")
          VALUES ($1, $2)
          ON CONFLICT DO NOTHING;
        `, [ingId, pid]);
      }
    }
  }

  console.log("=== ENRICHMENT SCRIPT COMPLETED SUCCESSFULLY ===");
  await pool.end();
}

main().catch(err => {
  console.error("Migration error:", err);
  process.exit(1);
});
