const AttendanceHistory = ({ history }) => {
  return (
    <div className="card overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-100">
        <h3 className="font-semibold text-slate-900">Activité récente</h3>
      </div>
      <div className="overflow-x-auto">
        <table className="table-modern">
          <thead>
            <tr>
              <th className="px-6 py-4">Date</th>
              <th className="px-6 py-4">Enregistrement</th>
              <th className="px-6 py-4">Sortie</th>
              <th className="px-6 py-4">Horaires de travail</th>
              <th className="px-6 py-4">Statut</th>
            </tr>
          </thead>
          <tbody>
            {history.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center py-12 text-slate-400">Aucun résultat trouvé</td>
              </tr>
            ) : (
              history.map((record) => {
                return (
                  <tr key={record._id || record.id}>
                    <td className="px-6 py-4 font-medium text-slate-900">
                      {record.dateFormatee}
                    </td>
                    <td className="px-6 py-4 font-medium text-slate-600">
                      {record.checkIn ? record.checkInFormate : "-"}
                    </td>
                    <td className="px-6 py-4 font-medium text-slate-600">
                      {record.checkOut ? record.checkOutFormate : "-"}
                      {record.checkOut && record.departAutomatique && (
                        <span className="ml-2 badge bg-slate-100 text-slate-600">Automatique</span>
                      )}
                    </td>
                    <td className="px-6 py-4 font-medium text-slate-600">
                      {record.checkOut ? record.workingHoursFormate : "-"}
                    </td>
                    <td className="px-6 py-4">
                      <span className={`badge ${record.status === "PRESENT" ? "badge-success" : record.status === "RETARD" ? "badge-warning" : "badge-danger"}`}>
                        {record.statusLibelle || record.status}
                      </span>
                      {record.anomalie && (
                        <div className="mt-1 text-xs text-slate-500">
                          {record.anomalieLibelle || "Anomalie"}
                          {record.regularise ? " (régularisé)" : ""}
                        </div>
                      )}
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

export default AttendanceHistory