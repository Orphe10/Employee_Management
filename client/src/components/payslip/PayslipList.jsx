import { Download } from 'lucide-react'


const PayslipList = ({ payslips, isAdmin }) => {
    return (
        <div className="card overflow-hidden">
            <div className="overflow-x-auto">
                <table className="table-modern">
                    <thead>
                        <tr>
                            {isAdmin && <th>Employé</th>}
                            <th>Période</th>
                            <th>Salaire de base</th>
                            <th>Salaire net</th>
                            <th className='text-center'>Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        {payslips.length === 0 ? (
                            <tr>
                                <td colSpan={isAdmin ? 5 : 4} className="text-center py-12 text-slate-400">Aucun bulletin de paie trouvé</td>
                            </tr>
                        ) : (
                            payslips.map((payslip) => {
                                const id = payslip.id || payslip._id
                                return (
                                    <tr key={id}>
                                        {isAdmin && (
                                            <td className="text-slate-900">
                                                {`${payslip.employee?.firstName ?? ""} ${payslip.employee?.lastName ?? ""}`.trim()}
                                            </td>
                                        )}
                                        <td className='text-slate-500'>
                                            {payslip.periodeFormatee}
                                        </td>

                                        <td className="text-slate-500">{payslip.basicSalaryFormate}</td>

                                        <td className="font-medium text-slate-800">{payslip.netSalaryFormate}</td>

                                        <td className='text-center'>
                                            <button aria-label='Télécharger' onClick={() => window.open(`/print/payslips/${id}`)} className='inline-flex items-center px-3 py-1.5 text-xs font-medium rounded text-blue-600 bg-blue-50 hover:bg-blue-100 transition-colors ring-1 ring-blue-600/10'> <Download className='w-3 h-3 mr-1.5' />Télécharger</button>
                                        </td>

                                    </tr>
                                )
                            })
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    )
}

export default PayslipList