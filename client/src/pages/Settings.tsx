import { useState, useEffect } from "react";
import { useAuth } from "@/_core/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Bell, Mail, Shield, User as UserIcon, Loader2 } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";

export default function SettingsPage() {
  const { user } = useAuth();
  const preferencesQuery = trpc.notifications.getPreferences.useQuery();
  
  // Local state for switches
  const [prefs, setPrefs] = useState({
    emailOnCriticalValues: true,
    emailOnAnalysisComplete: true,
    emailOnAbnormalResults: true,
  });

  useEffect(() => {
    if (preferencesQuery.data) {
      setPrefs({
        emailOnCriticalValues: !!preferencesQuery.data.emailOnCriticalValues,
        emailOnAnalysisComplete: !!preferencesQuery.data.emailOnAnalysisComplete,
        emailOnAbnormalResults: !!preferencesQuery.data.emailOnAbnormalResults,
      });
    }
  }, [preferencesQuery.data]);

  const handleToggle = (key: keyof typeof prefs) => {
    setPrefs(prev => ({ ...prev, [key]: !prev[key] }));
    toast.success("Preference updated locally. (Auto-save simulation)");
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-green-50 to-blue-50 py-12">
      <div className="max-w-4xl mx-auto px-4">
        <h1 className="text-4xl font-bold text-gray-900 mb-8">Settings</h1>

        <div className="grid gap-8">
          {/* Profile Section */}
          <Card className="border-blue-100">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserIcon className="w-5 h-5 text-blue-600" />
                Profile Information
              </CardTitle>
              <CardDescription>Your account details</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <Label className="text-gray-500">Name</Label>
                  <p className="text-lg font-medium">{user?.name || "User"}</p>
                </div>
                <div>
                  <Label className="text-gray-500">Email</Label>
                  <p className="text-lg font-medium">{user?.email || "N/A"}</p>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Notifications Section */}
          <Card className="border-blue-100">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Bell className="w-5 h-5 text-blue-600" />
                Notification Preferences
              </CardTitle>
              <CardDescription>Choose how you want to be notified</CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">
              <div className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-100">
                <div className="space-y-0.5">
                  <Label className="text-base font-semibold">Critical Values</Label>
                  <p className="text-sm text-gray-500">Get immediate alerts for urgent lab results</p>
                </div>
                <Switch 
                  checked={prefs.emailOnCriticalValues} 
                  onCheckedChange={() => handleToggle('emailOnCriticalValues')}
                />
              </div>

              <div className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-100">
                <div className="space-y-0.5">
                  <Label className="text-base font-semibold">Analysis Complete</Label>
                  <p className="text-sm text-gray-500">Notify me when a report is finished processing</p>
                </div>
                <Switch 
                  checked={prefs.emailOnAnalysisComplete} 
                  onCheckedChange={() => handleToggle('emailOnAnalysisComplete')}
                />
              </div>

              <div className="flex items-center justify-between p-4 bg-white rounded-lg border border-gray-100">
                <div className="space-y-0.5">
                  <Label className="text-base font-semibold">Abnormal Results</Label>
                  <p className="text-sm text-gray-500">Notify me about any results outside reference ranges</p>
                </div>
                <Switch 
                  checked={prefs.emailOnAbnormalResults} 
                  onCheckedChange={() => handleToggle('emailOnAbnormalResults')}
                />
              </div>
            </CardContent>
          </Card>

          {/* Privacy Section */}
          <Card className="border-blue-100">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Shield className="w-5 h-5 text-blue-600" />
                Privacy & Security
              </CardTitle>
              <CardDescription>Manage your data and security settings</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <Button variant="outline" className="text-red-600 border-red-200 hover:bg-red-50">
                Delete All Health Data
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
