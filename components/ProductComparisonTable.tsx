import Link from "next/link";
import { CheckCircle2, ShieldCheck, Star, ArrowRight, Award, Zap } from "lucide-react";

interface ComparisonItem {
  name: string;
  slug: string;
  category: string;
  form: string;
  bioavailability: string;
  certification: string;
  dose: string;
  pricePerDay: string;
  score: number;
  highlight: string;
}

const COMPARISON_DATA: ComparisonItem[] = [
  {
    name: "Magnesio Bisglicinato Quelado (Albion TRAACS®)",
    slug: "magnesio-bisglicinato-quelado-albion-400mg",
    category: "Minerales",
    form: "Bisglicinato 100% Quelado",
    bioavailability: "Muy Alta (>80%) — Transportador PEPT1",
    certification: "Albion TRAACS® / ICP-MS Metales Pesados",
    dose: "400 mg Mg elemental / 2 cápsulas",
    pricePerDay: "€0.41 / día",
    score: 9.8,
    highlight: "Máxima tolerancia digestiva, sin efecto laxante",
  },
  {
    name: "Vitamina D3 4000 UI + K2 MK-7 (AOVE)",
    slug: "vitamina-d3-k2-colecalciferol-4000-ui-mk7",
    category: "Vitaminas",
    form: "Colecalciferol + MK-7 todo-trans",
    bioavailability: "Óptima — Matriz de Aceite de Oliva Virgen",
    certification: "99.8% Isómero Trans / Libre OGM",
    dose: "4000 UI D3 + 100 mcg K2 / gota",
    pricePerDay: "€0.18 / día",
    score: 9.7,
    highlight: "Sinergia calcio-ósea sin calcificación arterial",
  },
  {
    name: "Ashwagandha KSM-66® Raíz 600mg",
    slug: "ashwagandha-ksm-66-raiz-concentrada-600mg",
    category: "Extractos Botánicos",
    form: "Extracto de espectro completo (raíz pura)",
    bioavailability: "Alta — Extracción limpia base acuosa",
    certification: "KSM-66® Patente (>5% withanólidos HPLC)",
    dose: "600 mg extracto / 1 cápsula",
    pricePerDay: "€0.38 / día",
    score: 9.6,
    highlight: "Reducción comprobada del 27.9% en cortisol",
  },
  {
    name: "Omega-3 Triglicéridos Ultra (IFOS 5★)",
    slug: "omega-3-ultra-puro-ifos-trigliceridos-1200mg",
    category: "Ácidos Grasos",
    form: "Triglicérido Natural Re-esterificado (rTG)",
    bioavailability: "+70% superior a ésteres etílicos (EE)",
    certification: "IFOS 5 Estrellas (TOTOX < 5.0)",
    dose: "800 mg EPA + 400 mg DHA / perla",
    pricePerDay: "€0.52 / día",
    score: 9.9,
    highlight: "Cero regusto, ultra baja oxidación marina",
  },
  {
    name: "Creatina Creapure® Monohidrato 500g",
    slug: "creatina-creapure-monohidrato-micronizada-500g",
    category: "Rendimiento",
    form: "Monohidrato Micronizado Malla 200",
    bioavailability: "Máxima — Absorción intestinal completa",
    certification: "Creapure® Alemania (>99.99% pureza)",
    dose: "5 g diarios / cacito medidor",
    pricePerDay: "€0.30 / día",
    score: 9.8,
    highlight: "Cero dicianodiamida ni subproductos de síntesis",
  },
  {
    name: "Probióticos Complex 50B UFC (14 Cepas)",
    slug: "probioticos-complex-50b-ufos-14-cepas",
    category: "Salud Digestiva",
    form: "14 Cepas vivas + Cápsula DRcaps®",
    bioavailability: "Protegida contra acidez gástrica y bilis",
    certification: "DRcaps® Liberación Entérica Retardada",
    dose: "50 Mil Millones UFC + Prebióticos FOS",
    pricePerDay: "€0.48 / día",
    score: 9.7,
    highlight: "Supervivencia al duodeno comprobada en laboratorio",
  },
];

export default function ProductComparisonTable() {
  return (
    <section className="bg-white rounded-3xl border border-light_cyan/80 p-6 sm:p-8 lg:p-10 shadow-sm mt-12 sm:mt-16 overflow-hidden">
      {/* Header */}
      <div className="max-w-3xl mb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-light_cyan/70 border border-french_blue/20 text-french_blue text-xs font-bold uppercase tracking-wider mb-3">
          <ShieldCheck className="w-3.5 h-3.5 text-french_blue" />
          <span>Matriz Comparativa de Calidad y Pureza 2026</span>
        </div>
        <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight leading-snug">
          Comparativa de Fórmulas de Suplementos Analizadas
        </h2>
        <p className="text-slate-600 text-sm sm:text-base mt-2 leading-relaxed">
          Contrastamos los parámetros clínicos determinantes: forma molecular, patente de pureza, biodisponibilidad medida y coste por toma diaria para ayudarle a elegir con criterio científico.
        </p>
      </div>

      {/* Table responsive container */}
      <div className="overflow-x-auto -mx-6 sm:mx-0 rounded-2xl border border-slate-200/80">
        <table className="w-full text-left border-collapse text-xs sm:text-sm">
          <thead>
            <tr className="bg-[#010226] text-white text-xs uppercase tracking-wider">
              <th className="py-4 px-4 sm:px-5 font-bold min-w-[220px]">Suplemento & Patente</th>
              <th className="py-4 px-3 sm:px-4 font-bold min-w-[170px]">Forma Química</th>
              <th className="py-4 px-3 sm:px-4 font-bold min-w-[190px]">Biodisponibilidad</th>
              <th className="py-4 px-3 sm:px-4 font-bold min-w-[180px]">Certificación Analítica</th>
              <th className="py-4 px-3 sm:px-4 font-bold min-w-[150px]">Dosis Activa</th>
              <th className="py-4 px-3 sm:px-4 font-bold min-w-[110px]">Coste / Día</th>
              <th className="py-4 px-3 sm:px-4 font-bold text-center min-w-[90px]">Puntuación</th>
              <th className="py-4 px-4 sm:px-5 font-bold text-right min-w-[130px]">Análisis</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 bg-white">
            {COMPARISON_DATA.map((item, index) => (
              <tr
                key={item.slug}
                className={`hover:bg-slate-50/80 transition-colors ${
                  index % 2 === 0 ? "bg-white" : "bg-slate-50/30"
                }`}
              >
                {/* Product Name & Highlight */}
                <td className="py-4 px-4 sm:px-5 align-top">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-french_blue block mb-0.5">
                    {item.category}
                  </span>
                  <Link
                    href={`/${item.slug}`}
                    className="font-bold text-slate-900 hover:text-bright_teal_blue transition-colors block text-sm"
                  >
                    {item.name}
                  </Link>
                  <span className="inline-flex items-center gap-1 text-[11px] text-emerald-700 mt-1 font-medium bg-emerald-50 px-2 py-0.5 rounded-md">
                    <CheckCircle2 className="w-3 h-3 text-emerald-600 flex-shrink-0" />
                    {item.highlight}
                  </span>
                </td>

                {/* Chemical Form */}
                <td className="py-4 px-3 sm:px-4 align-top font-medium text-slate-700">
                  {item.form}
                </td>

                {/* Bioavailability */}
                <td className="py-4 px-3 sm:px-4 align-top text-slate-600">
                  {item.bioavailability}
                </td>

                {/* Certification */}
                <td className="py-4 px-3 sm:px-4 align-top">
                  <span className="inline-flex items-center gap-1 font-semibold text-slate-800 bg-slate-100 px-2 py-1 rounded text-xs">
                    <Award className="w-3.5 h-3.5 text-french_blue flex-shrink-0" />
                    {item.certification}
                  </span>
                </td>

                {/* Active Dose */}
                <td className="py-4 px-3 sm:px-4 align-top font-medium text-slate-700">
                  {item.dose}
                </td>

                {/* Price per day */}
                <td className="py-4 px-3 sm:px-4 align-top font-bold text-slate-900">
                  {item.pricePerDay}
                </td>

                {/* Score */}
                <td className="py-4 px-3 sm:px-4 align-top text-center">
                  <span className="inline-flex items-center justify-center gap-1 bg-amber-50 text-amber-900 border border-amber-200/60 font-black px-2.5 py-1 rounded-full text-xs">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    {item.score}
                  </span>
                </td>

                {/* Link */}
                <td className="py-4 px-4 sm:px-5 align-top text-right">
                  <Link
                    href={`/${item.slug}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-french_blue hover:text-bright_teal_blue group"
                  >
                    <span>Ver reseña</span>
                    <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Editorial Methodology Footer Note */}
      <div className="mt-6 pt-5 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-slate-500">
        <p className="flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 text-bright_teal_blue flex-shrink-0" />
          <span>Datos analíticos cotejados con certificados de análisis de terceros (CoA) y literatura médica indexada en PubMed.</span>
        </p>
        <span className="text-slate-400">Actualizado: Noviembre 2026</span>
      </div>
    </section>
  );
}
