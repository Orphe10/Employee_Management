import mongoose from "mongoose";

const attendanceSchema = new mongoose.Schema({
    employeeId: { type: mongoose.Schema.Types.ObjectId, ref: "Employee", required: true },
    date: { type: Date, required: true },
    checkIn: { type: Date, default: null },
    checkOut: { type: Date, default: null },
    status: { type: String, enum: ["PRESENT", "ABSENT", "RETARD"], default: "PRESENT" },
    workingHours:{type:Number,default:null},
    dayType: {type: String, enum: ["Journée complète","Trois quarts de journée","Demi-journée", "courte journée", null], default: null},

    // --- Anomalies de pointage (consultables et régularisables par l'administrateur) ---
    // "ARRIVEE_NON_POINTEE" : aucune arrivée pointée entre 08h00 et 08h30 (enregistrée automatiquement à 08h31).
    anomalie: { type: String, enum: ["ARRIVEE_NON_POINTEE", null], default: null },
    // Vrai quand l'administrateur a régularisé l'anomalie (note facultative).
    regularise: { type: Boolean, default: false },
    noteAdmin: { type: String, default: "" },
    // Vrai quand le pointage a été clôturé automatiquement à 20h00 (départ non pointé).
    // Origine du départ : pointé par l'employé (MANUEL) ou enregistré par le système à 20:00 (AUTOMATIQUE).
    checkOutType: { type: String, enum: ["MANUEL", "AUTOMATIQUE", null], default: null },
    // Ancien indicateur (conservé pour les enregistrements existants) : remplacé par checkOutType.
    clotureAuto: { type: Boolean, default: false }
}, { timestamps: true })

attendanceSchema.index({employeeId:1, date:1},{unique:true})

const Attendance = mongoose.models.Attendance || mongoose.model("Attendance", attendanceSchema)

export default Attendance;