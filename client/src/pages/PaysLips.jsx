import { useCallback, useEffect, useState } from "react"
import Loading from "../components/Loading";
import PayslipList from "../components/payslip/PayslipList";
import GeneratePayslipFrom from "../components/payslip/GeneratePayslipFrom";
import {useAuth} from "../context/AuthContext";
import api from "../api/axios";
import toast from "react-hot-toast"

const PaysLips = () => {

  const [payslips, setPayslips] = useState([]);
  const [employees, setEmployees] = useState([]);
  const [loading, setLoading] = useState(true);
  const {user} = useAuth()
  const isAdmin = user?.role === "ADMIN";


  const fetchPayslip = useCallback(async () => {
    try {
      const res = await api.get("/payslips")
      setPayslips(res.data.data || [])
    } catch (error) {
      toast.error(error?.response?.data?.error || error?.message);
    }finally{
      setLoading(false);
    }
  }, [])

  useEffect(() => {
    fetchPayslip()
  },[fetchPayslip])

  useEffect(() => {
    if(isAdmin) api.get("/employees").then((res) => setEmployees(res.data.filter((e) => !e.isDeleted))).catch(() => {})
  },[isAdmin])

  if(loading) return <Loading/>

  return (
    <div className="animate-fade-in">
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-8">
        <div>
          <h1 className="page-title">Bulletins de paie</h1>
          <p className="page-subtitle">{isAdmin ? "Générer et gérer les bulletins de paie des Employés" : "L'historique de vos fiches de paie" }</p>
        </div>
        {isAdmin && <GeneratePayslipFrom employees={employees} onSuccess={fetchPayslip} />}
      </div>
      <PayslipList payslips={payslips} isAdmin={isAdmin}/>
    </div>
  )
}

export default PaysLips