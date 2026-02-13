import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, router, protectedProcedure } from "./_core/trpc";
import { z } from "zod";
import {
  createLabReport,
  updateLabReportStatus,
  getLabReportById,
  getUserLabReports,
  createLabValue,
  getReportLabValues,
  getReferenceRange,
  getGlossaryTerm,
  getGlossaryByAbbreviation,
  searchGlossary,
  getNotificationPreferences,
  getUserNotifications,
  createNotification,
} from "./db";
import { invokeLLM } from "./_core/llm";
import { notifyOwner } from "./_core/notification";
import { TRPCError } from "@trpc/server";
import { exec } from "child_process";
import { promisify } from "util";
import path from "path";

const execPromise = promisify(exec);

export const appRouter = router({
  system: systemRouter,

  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return {
        success: true,
      } as const;
    }),
  }),

  reports: router({
    list: protectedProcedure.query(async ({ ctx }) => {
      try {
        const reports = await getUserLabReports(ctx.user.id);
        return reports;
      } catch (error) {
        console.error("Error fetching reports:", error);
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "Failed to fetch reports",
        });
      }
    }),

    getById: protectedProcedure
      .input(z.object({ reportId: z.number() }))
      .query(async ({ ctx, input }) => {
        try {
          const report = await getLabReportById(input.reportId);
          if (!report) {
            throw new TRPCError({ code: "NOT_FOUND", message: "Report not found" });
          }
          if (report.userId !== ctx.user.id) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
          }
          const labValues = await getReportLabValues(input.reportId);
          return { ...report, labValues };
        } catch (error) {
          if (error instanceof TRPCError) throw error;
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to fetch report" });
        }
      }),

    analyze: protectedProcedure
      .input(z.object({ reportId: z.number(), extractedText: z.string() }))
      .mutation(async ({ ctx, input }) => {
        try {
          const report = await getLabReportById(input.reportId);
          if (!report || report.userId !== ctx.user.id) {
            throw new TRPCError({ code: "FORBIDDEN", message: "Access denied" });
          }

          await updateLabReportStatus(input.reportId, "processing");

          // Use Python NLP Pipeline for CBC parsing
          let parsedValues = [];
          try {
            const pythonScriptPath = path.join(process.cwd(), "server", "nlp_pipeline.py");
            const { stdout } = await execPromise(`python3 "${pythonScriptPath}" "${input.extractedText.replace(/"/g, '\\"')}"`);
            parsedValues = JSON.parse(stdout);
          } catch (pythonError) {
            console.error("Python NLP Pipeline failed, falling back to AI:", pythonError);
            parsedValues = await parseLabValuesWithAI(input.extractedText);
          }

          let hasCritical = false;
          for (const value of parsedValues) {
            const referenceRange = await getReferenceRange(value.testAbbreviation || value.testName);
            const interpretation = await generateInterpretation(
              value.testName,
              value.value,
              referenceRange || { rangeLowMale: value.referenceRangeLow, rangeHighMale: value.referenceRangeHigh },
              value.unit
            );

            if (interpretation.severity === "high") hasCritical = true;

            await createLabValue(input.reportId, { ...value, ...interpretation });
          }

          await updateLabReportStatus(input.reportId, "completed");

          // Notifications
          const prefs = await getNotificationPreferences(ctx.user.id);
          if (prefs?.emailOnAnalysisComplete) {
            await notifyOwner({
              title: "Lab Report Analysis Complete",
              content: `Your report "${report.fileName}" has been analyzed. ${hasCritical ? "Warning: Critical values detected." : "All values processed."}`,
            });
            await createNotification({
              userId: ctx.user.id,
              reportId: input.reportId,
              type: "analysis_complete",
              subject: "Analysis Complete",
              message: `Your report "${report.fileName}" is ready for review.`,
              emailSent: true,
              sentAt: new Date(),
            });
          }

          if (hasCritical && prefs?.emailOnCriticalValues) {
            await notifyOwner({
              title: "URGENT: Critical Lab Values Detected",
              content: `Critical values were detected in your report "${report.fileName}". Please review your results immediately.`,
            });
            await createNotification({
              userId: ctx.user.id,
              reportId: input.reportId,
              type: "critical_value",
              subject: "Critical Values Detected",
              message: `URGENT: Your report "${report.fileName}" contains values that require attention.`,
              emailSent: true,
              sentAt: new Date(),
            });
          }

          return { success: true };
        } catch (error) {
          console.error("Error analyzing report:", error);
          await updateLabReportStatus(input.reportId, "failed", error instanceof Error ? error.message : "Unknown error");
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to analyze report" });
        }
      }),

    compareTrends: protectedProcedure
      .input(z.object({ testNames: z.array(z.string()) }))
      .query(async ({ ctx, input }) => {
        try {
          const reports = await getUserLabReports(ctx.user.id);
          const reportIds = reports.filter(r => r.status === 'completed').map(r => r.id);
          
          const trendData: Record<string, any[]> = {};
          for (const reportId of reportIds) {
            const report = await getLabReportById(reportId);
            const values = await getReportLabValues(reportId);
            
            for (const val of values) {
              if (input.testNames.includes(val.testName)) {
                if (!trendData[val.testName]) trendData[val.testName] = [];
                trendData[val.testName].push({
                  date: report?.createdAt.toISOString().split('T')[0],
                  value: Number(val.value),
                  unit: val.unit,
                  status: val.status
                });
              }
            }
          }
          return trendData;
        } catch (error) {
          throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Failed to fetch trends" });
        }
      }),
  }),

  glossary: router({
    getTerm: publicProcedure.input(z.object({ term: z.string() })).query(async ({ input }) => {
      let entry = await getGlossaryTerm(input.term) || await getGlossaryByAbbreviation(input.term);
      if (!entry) {
        const aiDef = await generateGlossaryDefinition(input.term);
        return { term: input.term, definition: aiDef, source: "ai" };
      }
      return entry;
    }),
    search: publicProcedure.input(z.object({ query: z.string() })).query(async ({ input }) => {
      return searchGlossary(input.query);
    }),
  }),

  notifications: router({
    getPreferences: protectedProcedure.query(async ({ ctx }) => {
      return await getNotificationPreferences(ctx.user.id) || {
        emailOnCriticalValues: true,
        emailOnAnalysisComplete: true,
        emailOnAbnormalResults: true,
      };
    }),
    list: protectedProcedure.query(async ({ ctx }) => {
      return await getUserNotifications(ctx.user.id);
    }),
  }),

  upload: router({
    initiateUpload: protectedProcedure
      .input(z.object({ fileName: z.string(), fileSize: z.number(), mimeType: z.string() }))
      .mutation(async ({ ctx, input }) => {
        const fileKey = `lab-reports/${ctx.user.id}/${Date.now()}-${input.fileName}`;
        return { success: true, fileKey };
      }),

    completeUpload: protectedProcedure
      .input(z.object({ fileName: z.string(), fileUrl: z.string(), fileKey: z.string(), extractedText: z.string().optional() }))
      .mutation(async ({ ctx, input }) => {
        const result = await createLabReport(ctx.user.id, {
          fileName: input.fileName,
          fileUrl: input.fileUrl,
          fileKey: input.fileKey,
          extractedText: input.extractedText || null,
          reportDate: new Date(),
        });
        return { success: true, reportId: (result as any).insertId };
      }),
  }),
});

// Helper functions (same as before but simplified for brevity)
async function parseLabValuesWithAI(text: string) {
  const response = await invokeLLM({
    messages: [
      { role: "system", content: "Extract lab values as JSON array with: testName, testAbbreviation, value, unit, referenceRangeLow, referenceRangeHigh." },
      { role: "user", content: text }
    ],
    response_format: { type: "json_schema", json_schema: { name: "lab_values", strict: true, schema: { type: "array", items: { type: "object", properties: { testName: { type: "string" }, testAbbreviation: { type: "string" }, value: { type: "number" }, unit: { type: "string" }, referenceRangeLow: { type: "number" }, referenceRangeHigh: { type: "number" } }, required: ["testName", "value"] } } } }
  });
  const content = response.choices[0]?.message.content;
  return content ? JSON.parse(typeof content === 'string' ? content : JSON.stringify(content)) : [];
}

async function generateInterpretation(testName: string, value: number, referenceRange: any, unit: string) {
  const refLow = Number(referenceRange?.rangeLowMale || 0);
  const refHigh = Number(referenceRange?.rangeHighMale || 100);
  let status = "normal", severity = "none";

  if (value < refLow) {
    const dev = ((refLow - value) / refLow) * 100;
    if (dev < 5) { status = "borderline_low"; severity = "low"; }
    else if (dev < 20) { status = "low"; severity = "medium"; }
    else { status = "very_low"; severity = "high"; }
  } else if (value > refHigh) {
    const dev = ((value - refHigh) / refHigh) * 100;
    if (dev < 5) { status = "borderline_high"; severity = "low"; }
    else if (dev < 20) { status = "high"; severity = "medium"; }
    else { status = "very_high"; severity = "high"; }
  }

  const response = await invokeLLM({
    messages: [
      { role: "system", content: `Explain lab result to patient in 2 sentences. Status: ${status}` },
      { role: "user", content: `Test: ${testName}, Value: ${value} ${unit}, Range: ${refLow}-${refHigh}` }
    ]
  });

  const colors: Record<string, string> = { normal: "#A8E6A0", borderline: "#FFD966", high_sev: "#FFAAA5" };
  const color = status === "normal" ? colors.normal : (severity === "high" ? colors.high_sev : colors.borderline);
  const emoji = status === "normal" ? "✅" : (severity === "high" ? "🔴" : "⚠️");

  return {
    status, severity, color, emoji,
    interpretation: response.choices[0]?.message.content || "Result reviewed.",
    recommendation: "Discuss with your healthcare provider."
  };
}

async function generateGlossaryDefinition(term: string) {
  const response = await invokeLLM({
    messages: [
      { role: "system", content: "Provide clear, patient-friendly medical definition under 100 words." },
      { role: "user", content: `Define: ${term}` }
    ]
  });
  return response.choices[0]?.message.content || `${term} is a medical term.`;
}

export type AppRouter = typeof appRouter;
