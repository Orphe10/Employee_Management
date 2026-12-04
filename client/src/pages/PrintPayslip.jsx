import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import Loading from '../components/Loading';
import api from '../api/axios';

const PrintPayslip = () => {
  const { id } = useParams();
  const [payslip, setPayslip] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const charger = async () => {
      try {
        const res = await api.get(`/payslips/${id}`)
        setPayslip(res.data)
      } catch (error) {
        console.error(error)
      } finally {
        setLoading(false)
      }
    }
    charger()
  }, [id])

  if (loading) return <Loading />
  if (!payslip) return <p className='text-center py-12 text-slate-400'>Bulletin introuvable</p>
  return (
    <div className='max-w-2xl mx-auto p-4 sm:p-8 bg-white animate-fade-in'>
      <div className='text-center border-b border-slate-200 pb-6 mb-8'>
        <h1 className='text-2xl font-bold text-slate-900 tracking-tight'>FICHE DE PAIE</h1>
       {/* Période et montants déjà formatés en français par le backend */}
        <p className='text-slate-500 text-sm mt-1'>{payslip.periodeFormatee}</p>
      </div>
      <div className='grid grid-cols-1 sm:grid-cols-2 gap-6 mb-8'>
        <div>
          <p className='text-xs text-slate-400 uppercase tracking-wider mb-1'>Nom du salarié</p>
          <p className='font-semibold text-slate-900'>{payslip.employee?.firstName} {payslip.employee?.lastName}</p>
        </div>
        <div>
          <p className='text-xs text-slate-400 uppercase tracking-wider mb-1'>Poste</p>
          <p className='font-semibold text-slate-900'>{payslip.employee?.position} </p>
        </div>
        <div>
          <p className='text-xs text-slate-400 uppercase tracking-wider mb-1'>Email</p>
          <p className='font-semibold text-slate-900 break-all'>{payslip.employee?.email} </p>
        </div>
        <div>
          <p className='text-xs text-slate-400 uppercase tracking-wider mb-1'>Période</p>
          <p className='font-semibold text-slate-900'>{payslip.periodeFormatee} </p>
        </div>
      </div>
      <div className='rounded-xl border border-slate-200 overflow-hidden mb-8'>
        <table className='w-full text-sm'>
          <thead>
            <tr className='bg-slate-50'>
              <th className='text-left py-3 px-4 text-xs text-slate-500 uppercase tracking-wider'>Description</th>
              <th className='text-right py-3 px-4 text-xs text-slate-500 uppercase tracking-wider'>Montant</th>
            </tr>
          </thead>
          <tbody>
            <tr className='border-t border-slate-100'>
              <td className='py-3 px-4 text-slate-700'>Salaire de base</td>
              <td className='text-right py-3 px-4 text-slate-900 font-medium'>{payslip.basicSalaryFormate}</td>
            </tr>
            <tr className='border-t border-slate-100'>
              <td className='py-3 px-4 text-slate-700'>Indemnités</td>
              <td className='text-right py-3 px-4 text-slate-900 font-medium'>+ {payslip.allowancesFormate}</td>
            </tr>
            <tr className='border-t border-slate-100'>
              <td className='py-3 px-4 text-slate-700'>Déductions</td>
              <td className='text-right py-3 px-4 text-slate-900 font-medium'>- {payslip.deductionsFormate}</td>
            </tr>
            <tr className='border-t-2 border-slate-200 bg-slate-50'>
              <td className='py-3 px-4 text-slate-900 font-bold'>Salaire net</td>
              <td className='text-right py-3 px-4 text-slate-900 font-bold text-lg'>{payslip.netSalaryFormate}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className='text-center'>
        <button className='btn-primary print:hidden' onClick={() => window.print()}>
          Imprimer la fiche de paie
        </button>
      </div>
    </div>
  )
}

export default PrintPayslip